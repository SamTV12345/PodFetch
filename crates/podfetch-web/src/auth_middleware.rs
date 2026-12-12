use crate::app_state::AppState;
use crate::auth::{AuthControllerError, parse_basic_auth};
use axum::extract::{Request, State};
use axum::http::header::AUTHORIZATION;
use axum::middleware::Next;
use axum::response::Response;
use common_infrastructure::config::{EnvironmentService, ReverseProxyConfig};
use common_infrastructure::error::ErrorSeverity::Warning;
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use common_infrastructure::http::get_async_sync_client;
use jsonwebtoken::jwk::{Jwk, JwkSet};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use podfetch_identity::api::Principal;
use podfetch_identity::domain::user::User;
use podfetch_identity::services::user_auth::service::UserAuthService;
use serde_json::Value;
use std::fmt::Display;
use std::sync::{Arc, PoisonError, RwLock};
use tracing::info;

enum AuthType {
    Basic,
    Oidc,
    Proxy,
    None,
}

pub struct AuthFilter;

/// Makes the authenticated user available to handlers: every context gets
/// the [`Principal`]; the full user (credentials, profile) stays for the
/// identity context's own handlers.
fn attach_user(request: &mut Request, user: User) {
    request.extensions_mut().insert(Principal::from(&user));
    request
        .extensions_mut()
        .insert(FeedApiKey(user.api_key.clone()));
    request.extensions_mut().insert(user);
}

/// The caller's own API key, for building personal feed and file URLs
/// (`?apiKey=…`) only. Kept apart from [`Principal`] so that other contexts
/// never see credentials.
#[derive(Debug, Clone, Default)]
pub struct FeedApiKey(pub Option<String>);

impl FeedApiKey {
    pub fn as_deref(&self) -> Option<&str> {
        self.0.as_deref()
    }
}

pub async fn handle_basic_auth(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response, CustomError> {
    let user = handle_auth_internal(&mut request, AuthType::Basic, &state).await?;
    attach_user(&mut request, user);
    Ok(next.run(request).await)
}

/// The identity provider's signing keys, fetched lazily and refreshed when a
/// token is signed with a key we do not know yet (key rotation). One per
/// application (`AppState::jwks`).
#[derive(Default)]
pub struct JwksCache(RwLock<Option<Arc<JwkSet>>>);

fn unavailable(reason: impl Display) -> CustomError {
    tracing::error!("OIDC provider unavailable: {reason}");
    CustomErrorInner::Unknown(ErrorSeverity::Error).into()
}

fn forbidden() -> CustomError {
    CustomErrorInner::Forbidden(Warning).into()
}

pub async fn get_jwks(
    environment: &EnvironmentService,
    jwks_uri: &str,
) -> Result<JwkSet, CustomError> {
    get_async_sync_client(environment)
        .build()
        .map_err(unavailable)?
        .get(jwks_uri)
        .send()
        .await
        .map_err(unavailable)?
        .error_for_status()
        .map_err(unavailable)?
        .json::<JwkSet>()
        .await
        .map_err(unavailable)
}

/// Returns the key set, fetching it if it is missing or `force_refresh` is set.
async fn jwks(
    cache: &JwksCache,
    environment: &EnvironmentService,
    jwks_uri: &str,
    force_refresh: bool,
) -> Result<Arc<JwkSet>, CustomError> {
    if !force_refresh
        && let Some(cached) = cache
            .0
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    {
        return Ok(cached);
    }
    let fresh = Arc::new(get_jwks(environment, jwks_uri).await?);
    *cache.0.write().unwrap_or_else(PoisonError::into_inner) = Some(fresh.clone());
    Ok(fresh)
}

/// Picks the key a token was signed with: the one matching its `kid`, or the
/// first key when the token does not name one.
fn select_jwk<'a>(jwks: &'a JwkSet, kid: Option<&str>) -> Option<&'a Jwk> {
    match kid {
        Some(kid) => jwks.find(kid),
        None => jwks.keys.first(),
    }
}

/// Verifies `token` against `jwk` and returns its `preferred_username` claim.
fn verify_token(token: &str, jwk: &Jwk, client_id: &str) -> Result<String, CustomError> {
    let key = DecodingKey::from_jwk(jwk).map_err(|e| {
        tracing::error!("Unusable JWK: {e}");
        forbidden()
    })?;
    let Some(alg) = jwk
        .common
        .key_algorithm
        .and_then(|alg| Algorithm::try_from(alg).ok())
    else {
        tracing::error!("JWK has no supported signing algorithm");
        return Err(forbidden());
    };
    let mut validation = Validation::new(alg);
    validation.set_audience(&[client_id]);

    let decoded = decode::<Value>(token, &key, &validation).map_err(|e| {
        tracing::debug!("Rejected OIDC token: {e}");
        forbidden()
    })?;
    decoded
        .claims
        .get("preferred_username")
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or_else(forbidden)
}

/// Extracts the token of an `Authorization: Bearer <token>` header.
fn bearer_token(req: &Request) -> Result<&str, CustomError> {
    let header = req
        .headers()
        .get(AUTHORIZATION)
        .ok_or_else(|| CustomErrorInner::UnAuthorized("Unauthorized".to_owned(), Warning))?
        .to_str()
        .map_err(|_| forbidden())?;
    Ok(header.strip_prefix("Bearer ").unwrap_or(header))
}

pub async fn handle_oidc_auth(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response, CustomError> {
    let user = handle_auth_internal(&mut request, AuthType::Oidc, &state).await?;
    attach_user(&mut request, user);
    Ok(next.run(request).await)
}

pub async fn handle_proxy_auth(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response, CustomError> {
    let user = handle_auth_internal(&mut request, AuthType::Proxy, &state).await?;
    attach_user(&mut request, user);
    Ok(next.run(request).await)
}

pub async fn handle_no_auth(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response, CustomError> {
    let user = handle_auth_internal(&mut request, AuthType::None, &state).await?;
    attach_user(&mut request, user);
    Ok(next.run(request).await)
}

/// The header apps send their user's API key in: for clients that can't do
/// the server's login (an OIDC flow, a second factor), e.g. Android Auto.
pub const API_KEY_HEADER: &str = "X-API-Key";

async fn handle_auth_internal(
    req: &mut Request,
    auth_type: AuthType,
    state: &AppState,
) -> Result<User, CustomError> {
    // The API key opens the API whatever the login is, as it already opens
    // feeds, streams, gPodder and Audiobookshelf.
    if let Some(key) = req.headers().get(API_KEY_HEADER) {
        let key = key.to_str().map_err(|_| forbidden())?.trim();
        return state
            .user_auth_service
            .find_by_api_key(key)?
            .ok_or_else(forbidden);
    }
    match auth_type {
        AuthType::Basic => {
            AuthFilter::handle_basic_auth_internal(req, state.user_auth_service.as_ref())
        }
        AuthType::Oidc => {
            AuthFilter::handle_oidc_auth_internal(
                req,
                state.user_auth_service.as_ref(),
                state.environment.as_ref(),
                &state.jwks,
            )
            .await
        }
        AuthType::Proxy => {
            let config = state
                .environment
                .reverse_proxy_config
                .as_ref()
                .ok_or_else(|| unavailable("Reverse proxy auth is enabled but not configured"))?;
            AuthFilter::handle_proxy_auth_internal(req, config, state.user_auth_service.as_ref())
        }
        AuthType::None => state.user_auth_service.ensure_admin_user(),
    }
}

impl AuthFilter {
    fn map_auth_error(error: AuthControllerError<CustomError>) -> CustomError {
        match error {
            AuthControllerError::Forbidden => CustomErrorInner::Forbidden(Warning).into(),
            AuthControllerError::Unauthorized(message) => {
                CustomErrorInner::UnAuthorized(message, Warning).into()
            }
            AuthControllerError::Service(error) => error,
        }
    }

    pub fn extract_basic_auth(auth: &str) -> Result<(String, String), CustomError> {
        parse_basic_auth::<CustomError>(auth).map_err(Self::map_auth_error)
    }

    pub fn basic_auth_login(rq: &str) -> Result<(String, String), CustomError> {
        let (u, p) = Self::extract_basic_auth(rq)?;

        Ok((u.clone(), p.clone()))
    }

    fn handle_basic_auth_internal(
        req: &Request,
        user_auth_service: &UserAuthService,
    ) -> Result<User, CustomError> {
        let opt_auth_header = req.headers().get("Authorization");
        match opt_auth_header {
            Some(header) => match header.to_str() {
                Ok(auth) => {
                    let (user, password) = AuthFilter::extract_basic_auth(auth)?;

                    let found_user = user_auth_service
                        .find_by_username(&user)
                        .map_err(|_| CustomErrorInner::Forbidden(Warning))?;

                    // With two-factor on, a login session token or the API key
                    // stands in for the password; the password alone is refused.
                    if user_auth_service.verify_secret(&found_user, &password)? {
                        // Stream and feed URLs carry the user's api key; a user
                        // without one (e.g. the admin from the environment)
                        // couldn't play episodes that aren't downloaded.
                        user_auth_service.ensure_api_key(found_user)
                    } else {
                        Err(CustomErrorInner::Forbidden(Warning).into())
                    }
                }
                Err(_) => Err(CustomErrorInner::Forbidden(Warning).into()),
            },
            None => Err(CustomErrorInner::Forbidden(Warning).into()),
        }
    }

    async fn handle_oidc_auth_internal(
        req: &mut Request,
        user_auth_service: &UserAuthService,
        environment: &EnvironmentService,
        cache: &JwksCache,
    ) -> Result<User, CustomError> {
        let oidc = environment
            .oidc_config
            .as_ref()
            .ok_or_else(|| unavailable("OIDC is enabled but not configured"))?;
        let token = bearer_token(req)?;
        let kid = decode_header(token).map_err(|_| forbidden())?.kid;

        let mut keys = jwks(cache, environment, &oidc.jwks_uri, false).await?;
        if select_jwk(&keys, kid.as_deref()).is_none() {
            // The provider may have rotated its keys since we fetched them.
            keys = jwks(cache, environment, &oidc.jwks_uri, true).await?;
        }
        let Some(jwk) = select_jwk(&keys, kid.as_deref()) else {
            tracing::error!("No matching JWK found at {}", oidc.jwks_uri);
            return Err(forbidden());
        };
        let username = verify_token(token, jwk, &oidc.client_id)?;

        let user = find_or_create_user(user_auth_service, &username)?;
        // The UI needs an api key to open its socket.io connection.
        user_auth_service.ensure_api_key(user)
    }

    fn handle_proxy_auth_internal(
        req: &Request,
        reverse_proxy_config: &ReverseProxyConfig,
        user_auth_service: &UserAuthService,
    ) -> Result<User, CustomError> {
        let Some(header) = req.headers().get(&reverse_proxy_config.header_name) else {
            info!("Reverse proxy is enabled but no header is provided");
            return Err(forbidden());
        };
        let username = header.to_str().map_err(|_| forbidden())?;

        let user = match user_auth_service.find_by_username(username) {
            Ok(user) => user,
            Err(_) if reverse_proxy_config.auto_sign_up => {
                find_or_create_user(user_auth_service, username)?
            }
            Err(_) => return Err(forbidden()),
        };
        // Stream and feed URLs carry the user's api key.
        user_auth_service.ensure_api_key(user)
    }
}

/// Signs up a user the identity provider (or reverse proxy) vouches for. A
/// fresh login sends several requests at once; when another one created the
/// user first, the insert fails on the unique username and the user is read
/// back instead.
fn find_or_create_user(
    user_auth_service: &UserAuthService,
    username: &str,
) -> Result<User, CustomError> {
    if let Ok(user) = user_auth_service.find_by_username(username) {
        return Ok(user);
    }
    user_auth_service
        .create_user(username.to_owned(), "user".to_owned(), None, false)
        .or_else(|error| {
            user_auth_service
                .find_by_username(username)
                .map_err(|_| error)
        })
}

#[cfg(test)]
mod test {
    use crate::app_state::AppState;
    use axum::extract::Request;

    use crate::auth_middleware::{API_KEY_HEADER, AuthFilter};

    use crate::test_support::tests::handle_test_startup;
    use crate::test_utils::test::create_random_user;
    use common_infrastructure::config::ReverseProxyConfig;

    fn app_state() -> AppState {
        crate::test_support::tests::app_state()
    }

    #[test]
    fn test_basic_auth_login() {
        let result = AuthFilter::extract_basic_auth("Basic dGVzdDp0ZXN0");
        assert!(result.is_ok());
        let (u, p) = result.unwrap();
        assert_eq!(u, "test");
        assert_eq!(p, "test");
    }

    #[test]
    fn test_basic_auth_login_with_special_characters() {
        let result = AuthFilter::extract_basic_auth("Basic dGVzdCTDvMOWOnRlc3Q=");
        assert!(result.is_ok());
        let (u, p) = result.unwrap();
        assert_eq!(u, "test$üÖ");
        assert_eq!(p, "test");
    }

    #[tokio::test]
    async fn test_proxy_auth_with_no_header_in_request_auto_sign_up() {
        let _router = handle_test_startup().await;
        let rv_config = ReverseProxyConfig {
            header_name: "X-Auth".to_string(),
            auto_sign_up: true,
        };

        let req = Request::builder()
            .header("Content-Type", "text/plain")
            .body("".into())
            .unwrap();
        let state = app_state();
        let result = AuthFilter::handle_proxy_auth_internal(
            &req,
            &rv_config,
            state.user_auth_service.as_ref(),
        );

        assert!(result.is_err());
    }

    #[tokio::test]
    async fn test_proxy_auth_with_header_in_request_auto_sign_up() {
        let _server = handle_test_startup().await;
        let rv_config = ReverseProxyConfig {
            header_name: "X-Auth".to_string(),
            auto_sign_up: false,
        };
        let req = Request::builder()
            .header("Content-Type", "text/plain")
            .header("X-Auth", "test1")
            .body("".into())
            .unwrap();
        let state = app_state();
        let result = AuthFilter::handle_proxy_auth_internal(
            &req,
            &rv_config,
            state.user_auth_service.as_ref(),
        );

        assert!(result.is_err());
    }

    #[tokio::test]
    async fn test_proxy_auth_with_header_in_request_auto_sign_up_false() {
        let _server = handle_test_startup().await;
        let rv_config = ReverseProxyConfig {
            header_name: "X-Auth".to_string(),
            auto_sign_up: true,
        };

        let req = Request::builder()
            .header("Content-Type", "text/plain")
            .header("X-Auth", "test")
            .body("".into())
            .unwrap();
        let state = app_state();
        let result = AuthFilter::handle_proxy_auth_internal(
            &req,
            &rv_config,
            state.user_auth_service.as_ref(),
        );

        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_basic_auth_no_header() {
        let _router = handle_test_startup().await;

        let req = Request::builder()
            .header("Content-Type", "text/plain")
            .body("".into())
            .unwrap();
        let state = app_state();
        let result = AuthFilter::handle_basic_auth_internal(&req, state.user_auth_service.as_ref());

        assert!(result.is_err());
    }

    #[tokio::test]
    async fn test_basic_auth_header_no_user() {
        let _router = handle_test_startup().await;

        let req = Request::builder()
            .header("Content-Type", "text/plain")
            .header("Authorization", "Bearer dGVzdDp0ZXN0")
            .body("".into())
            .unwrap();
        let state = app_state();
        let result = AuthFilter::handle_basic_auth_internal(&req, state.user_auth_service.as_ref());

        assert!(result.is_err());
    }

    #[tokio::test]
    async fn test_basic_auth_header_other_user() {
        // given
        let _router = handle_test_startup().await;
        let state = app_state();
        state
            .user_admin_service
            .create_user(create_random_user())
            .unwrap();

        let req = Request::builder()
            .header("Content-Type", "text/plain")
            .header("Authorization", "Bearer dGVzdDp0ZXN0")
            .body("".into())
            .unwrap();

        // when
        let result = AuthFilter::handle_basic_auth_internal(&req, state.user_auth_service.as_ref());

        // then
        assert!(result.is_err());
    }

    #[tokio::test]
    async fn basic_auth_gives_a_user_without_api_key_one_for_stream_urls() {
        let _router = handle_test_startup().await;
        let state = app_state();
        let created = state
            .user_admin_service
            .create_user(create_random_user())
            .unwrap();
        assert!(created.api_key.is_none());

        // testuser:testuser
        let req = Request::builder()
            .header("Authorization", "Basic dGVzdHVzZXI6dGVzdHVzZXI=")
            .body("".into())
            .unwrap();
        let user =
            AuthFilter::handle_basic_auth_internal(&req, state.user_auth_service.as_ref()).unwrap();

        let key = user.api_key.clone().expect("an api key");
        assert!(!key.is_empty());
        // Kept: the next request gets the same key.
        let again =
            AuthFilter::handle_basic_auth_internal(&req, state.user_auth_service.as_ref()).unwrap();
        assert_eq!(again.api_key, Some(key));
    }

    #[tokio::test]
    async fn proxy_auth_gives_its_user_an_api_key() {
        let _server = handle_test_startup().await;
        let rv_config = ReverseProxyConfig {
            header_name: "X-Auth".to_string(),
            auto_sign_up: true,
        };
        let req = Request::builder()
            .header("X-Auth", "proxied-user")
            .body("".into())
            .unwrap();
        let state = app_state();
        let user = AuthFilter::handle_proxy_auth_internal(
            &req,
            &rv_config,
            state.user_auth_service.as_ref(),
        )
        .unwrap();
        assert!(user.api_key.is_some_and(|key| !key.is_empty()));
    }

    #[tokio::test]
    async fn the_api_key_header_opens_the_api_for_its_user() {
        let server = handle_test_startup().await;
        let state = app_state();
        let mut user = create_random_user();
        user.username = format!("keyed-{}", uuid::Uuid::new_v4().simple());
        user.api_key = Some(format!("key-{}", uuid::Uuid::new_v4().simple()));
        let user = state.user_admin_service.create_user(user).unwrap();
        let key = user.api_key.clone().unwrap();

        // The test server logs in as the admin; with a key the key's user counts.
        assert_eq!(
            server.test_server.get("/api/v1/users").await.status_code(),
            200
        );
        let as_key_user = server
            .test_server
            .get("/api/v1/users")
            .add_header(API_KEY_HEADER, key.as_str())
            .await;
        assert_eq!(as_key_user.status_code(), 403);

        let own = server
            .test_server
            .get("/api/v1/users/me")
            .add_header(API_KEY_HEADER, key.as_str())
            .await;
        assert_eq!(own.status_code(), 200);
        assert_eq!(
            own.json::<serde_json::Value>()["username"],
            serde_json::json!(user.username)
        );

        let wrong = server
            .test_server
            .get("/api/v1/users/me")
            .add_header(API_KEY_HEADER, "not-a-key")
            .await;
        assert_eq!(wrong.status_code(), 403);
    }

    #[tokio::test]
    async fn test_basic_auth_header_correct_user_wrong_password() {
        // given
        let _router = handle_test_startup().await;
        let state = app_state();
        state
            .user_admin_service
            .create_user(create_random_user())
            .unwrap();

        let req = Request::builder()
            .header("Content-Type", "text/plain")
            .header("Authorization", "Bearer dGVzdHVzZXI6dGVzdA==")
            .body("".into())
            .unwrap();
        // when
        let result = AuthFilter::handle_basic_auth_internal(&req, state.user_auth_service.as_ref());

        // then
        assert!(result.is_err());
    }
}

#[cfg(test)]
mod oidc_tests {
    use super::*;
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use jsonwebtoken::{EncodingKey, Header, encode};
    use serde_json::json;

    const CLIENT_ID: &str = "podfetch";

    fn key_set() -> JwkSet {
        let jwk = |kid: &str, secret: &[u8]| json!({"kty": "oct", "kid": kid, "alg": "HS256", "k": URL_SAFE_NO_PAD.encode(secret)});
        serde_json::from_value(
            json!({"keys": [jwk("old", b"old-secret"), jwk("new", b"new-secret")]}),
        )
        .unwrap()
    }

    fn token(kid: Option<&str>, secret: &[u8], aud: &str) -> String {
        let mut header = Header::new(Algorithm::HS256);
        header.kid = kid.map(str::to_owned);
        let claims = json!({
            "preferred_username": "alice",
            "aud": aud,
            "exp": chrono::Utc::now().timestamp() + 600,
        });
        encode(&header, &claims, &EncodingKey::from_secret(secret).unwrap()).unwrap()
    }

    #[test]
    fn selects_the_key_named_by_kid() {
        let keys = key_set();
        assert_eq!(
            select_jwk(&keys, Some("new"))
                .unwrap()
                .common
                .key_id
                .as_deref(),
            Some("new")
        );
        assert!(select_jwk(&keys, Some("unknown")).is_none());
        assert_eq!(
            select_jwk(&keys, None).unwrap().common.key_id.as_deref(),
            Some("old")
        );
    }

    #[test]
    fn accepts_a_token_signed_with_a_rotated_key() {
        let keys = key_set();
        let token = token(Some("new"), b"new-secret", CLIENT_ID);
        let jwk = select_jwk(&keys, Some("new")).unwrap();
        assert_eq!(verify_token(&token, jwk, CLIENT_ID).unwrap(), "alice");
    }

    #[test]
    fn rejects_wrong_signature_and_audience() {
        let keys = key_set();
        let jwk = select_jwk(&keys, Some("new")).unwrap();
        assert!(verify_token(&token(Some("new"), b"forged", CLIENT_ID), jwk, CLIENT_ID).is_err());
        assert!(verify_token(&token(Some("new"), b"new-secret", "other"), jwk, CLIENT_ID).is_err());
    }

    #[test]
    fn bearer_prefix_is_optional() {
        let req = |value: &str| {
            Request::builder()
                .header(AUTHORIZATION, value)
                .body(axum::body::Body::empty())
                .unwrap()
        };
        assert_eq!(bearer_token(&req("Bearer abc")).unwrap(), "abc");
        assert_eq!(bearer_token(&req("abc")).unwrap(), "abc");
        let missing = Request::builder().body(axum::body::Body::empty()).unwrap();
        assert!(bearer_token(&missing).is_err());
    }
}
