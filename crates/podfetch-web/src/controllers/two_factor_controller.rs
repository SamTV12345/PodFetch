//! Two-factor login (TOTP) for the signed-in user, and the admin reset.
//!
//! Turning it on changes what the client sends as the password: from then
//! on the password alone is refused, so `enable` hands back a session token
//! for the client that turned it on, and `disable` takes the password so
//! that client can go back to it.

use crate::app_state::AppState;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::{Extension, Json};
use common_infrastructure::error::ErrorSeverity::{Info, Warning};
use common_infrastructure::error::{CustomError, CustomErrorInner};
use podfetch_identity::domain::user::User;
use qrcode::QrCode;
use qrcode::render::svg;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorStatusDto {
    pub enabled: bool,
    pub recovery_codes_left: usize,
    /// False for users who log in through OIDC or a reverse proxy: their
    /// second factor belongs there.
    pub available: bool,
}

#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorSetupDto {
    /// For typing into the app by hand.
    pub secret: String,
    pub otpauth_url: String,
    /// The `otpauth_url` as a QR code (SVG).
    pub qr_code_svg: String,
}

#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorCodeRequest {
    /// A code from the authenticator app, or a recovery code.
    pub code: String,
}

#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorDisableRequest {
    pub code: String,
    /// The account password, which the client sends again from now on.
    pub password: String,
}

#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorEnabledDto {
    /// Shown once; each one works once in place of a code.
    pub recovery_codes: Vec<String>,
    /// Send this in place of the password from now on.
    pub session_token: String,
}

#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryCodesDto {
    pub recovery_codes: Vec<String>,
}

/// Two-factor login protects the local password; nothing to protect without one.
fn require_password_login(user: &User) -> Result<(), CustomError> {
    if user.password.is_none() {
        return Err(CustomErrorInner::BadRequest(
            "Two-factor login is for accounts with a password".to_string(),
            Info,
        )
        .into());
    }
    Ok(())
}

#[utoipa::path(
get,
path="/two-factor",
responses((status = 200, description = "Whether the signed-in user has two-factor login on", body = TwoFactorStatusDto)),
tag="two-factor"
)]
pub async fn get_two_factor(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
) -> Result<Json<TwoFactorStatusDto>, CustomError> {
    let status = state.two_factor_service.status(user.id)?;
    Ok(Json(TwoFactorStatusDto {
        enabled: status.enabled,
        recovery_codes_left: status.recovery_codes_left,
        available: user.password.is_some() && state.environment.http_basic,
    }))
}

#[utoipa::path(
post,
path="/two-factor/setup",
responses((status = 200, description = "A new secret for the authenticator app; two-factor stays off until `enable`", body = TwoFactorSetupDto)),
tag="two-factor"
)]
pub async fn setup_two_factor(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
) -> Result<Json<TwoFactorSetupDto>, CustomError> {
    require_password_login(&user)?;
    let setup = state
        .two_factor_service
        .begin_setup(user.id, &user.username)?;
    let qr_code_svg = QrCode::new(setup.otpauth_url.as_bytes())
        .map_err(|error| {
            tracing::error!("could not draw the two-factor QR code: {error}");
            CustomError::from(CustomErrorInner::Unknown(Warning))
        })?
        .render::<svg::Color>()
        .min_dimensions(200, 200)
        .quiet_zone(true)
        .build();
    Ok(Json(TwoFactorSetupDto {
        secret: setup.secret,
        otpauth_url: setup.otpauth_url,
        qr_code_svg,
    }))
}

#[utoipa::path(
post,
path="/two-factor/enable",
request_body = TwoFactorCodeRequest,
responses((status = 200, description = "Two-factor login is on", body = TwoFactorEnabledDto)),
tag="two-factor"
)]
pub async fn enable_two_factor(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Json(request): Json<TwoFactorCodeRequest>,
) -> Result<Json<TwoFactorEnabledDto>, CustomError> {
    require_password_login(&user)?;
    let recovery_codes = state.two_factor_service.enable(user.id, &request.code)?;
    let session_token = state.two_factor_service.create_session(user.id)?;
    Ok(Json(TwoFactorEnabledDto {
        recovery_codes,
        session_token,
    }))
}

#[utoipa::path(
post,
path="/two-factor/disable",
request_body = TwoFactorDisableRequest,
responses((status = 200, description = "Two-factor login is off; the password works alone again")),
tag="two-factor"
)]
pub async fn disable_two_factor(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Json(request): Json<TwoFactorDisableRequest>,
) -> Result<StatusCode, CustomError> {
    let password_matches = user
        .password
        .as_deref()
        .is_some_and(|stored| stored == sha256::digest(&request.password));
    if !password_matches {
        return Err(
            CustomErrorInner::BadRequest("The password is not right".to_string(), Info).into(),
        );
    }
    state.two_factor_service.disable(user.id, &request.code)?;
    Ok(StatusCode::OK)
}

#[utoipa::path(
post,
path="/two-factor/recovery-codes",
request_body = TwoFactorCodeRequest,
responses((status = 200, description = "New recovery codes; the old ones stop working", body = RecoveryCodesDto)),
tag="two-factor"
)]
pub async fn regenerate_recovery_codes(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Json(request): Json<TwoFactorCodeRequest>,
) -> Result<Json<RecoveryCodesDto>, CustomError> {
    let recovery_codes = state
        .two_factor_service
        .regenerate_recovery_codes(user.id, &request.code)?;
    Ok(Json(RecoveryCodesDto { recovery_codes }))
}

#[utoipa::path(
delete,
path="/users/{username}/two-factor",
responses((status = 200, description = "Turns another user's two-factor login off (admins only), for a lost phone")),
tag="two-factor"
)]
pub async fn reset_two_factor(
    State(state): State<AppState>,
    Path(username): Path<String>,
    Extension(requester): Extension<User>,
) -> Result<StatusCode, CustomError> {
    if !requester.is_admin() {
        return Err(CustomErrorInner::Forbidden(Warning).into());
    }
    let user = state.user_auth_service.find_by_username(&username)?;
    state.two_factor_service.reset(user.id)?;
    Ok(StatusCode::OK)
}

#[utoipa::path(
post,
path="/logout",
responses((status = 200, description = "Ends the login session the request was made with, if any")),
tag="sys"
)]
pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<StatusCode, CustomError> {
    let credentials = headers
        .get("Authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| crate::auth_middleware::AuthFilter::extract_basic_auth(value).ok());
    if let Some((_, token)) = credentials {
        // Ends nothing when it is a password: only session tokens are stored.
        state.two_factor_service.end_session(&token)?;
    }
    Ok(StatusCode::OK)
}

pub fn get_two_factor_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_two_factor))
        .routes(routes!(setup_two_factor))
        .routes(routes!(enable_two_factor))
        .routes(routes!(disable_two_factor))
        .routes(routes!(regenerate_recovery_codes))
        .routes(routes!(reset_two_factor))
        .routes(routes!(logout))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::controllers::sys_info_controller::login;
    use crate::test_support::tests::{app_state, handle_test_startup};
    use base64::Engine;
    use chrono::Utc;
    use common_infrastructure::error::ErrorType;
    use podfetch_identity::domain::two_factor::{STEP_SECONDS, code_at_step};
    use podfetch_identity::login::LoginRequest;
    use podfetch_identity::role::Role;
    use uuid::Uuid;

    const PASSWORD: &str = "correct horse";

    fn new_user(role: Role) -> User {
        let mut user = User::new(
            Uuid::new_v4(),
            format!("totp-{}", Uuid::new_v4()),
            role,
            Some(sha256::digest(PASSWORD)),
            Utc::now().naive_utc(),
            true,
        );
        user.api_key = Some(format!("key-{}", Uuid::new_v4().simple()));
        // The stored user: the database gives it its own id, the one requests come with.
        app_state().user_admin_service.create_user(user).unwrap()
    }

    fn current_code(secret: &str) -> String {
        code_at_step(secret, Utc::now().timestamp() / STEP_SECONDS).unwrap()
    }

    async fn log_in(
        user: &User,
        password: &str,
        code: Option<&str>,
    ) -> Result<Option<String>, String> {
        login(
            State(app_state()),
            Json(LoginRequest {
                username: user.username.clone(),
                password: password.to_string(),
                totp_code: code.map(str::to_string),
            }),
        )
        .await
        .map(|response| response.0.session_token)
        .map_err(|error| match error {
            ErrorType::ApiErrorType(error) => error.value.error_code,
            ErrorType::CustomErrorType(error) => format!("{:?}", error.inner),
        })
    }

    /// Turns two-factor on for a new user; returns the user and the recovery codes.
    async fn user_with_two_factor() -> (User, Vec<String>, String) {
        let user = new_user(Role::User);
        let setup = setup_two_factor(State(app_state()), Extension(user.clone()))
            .await
            .unwrap()
            .0;
        assert!(setup.qr_code_svg.starts_with("<?xml"));
        assert!(setup.otpauth_url.contains(&setup.secret));
        let enabled = enable_two_factor(
            State(app_state()),
            Extension(user.clone()),
            Json(TwoFactorCodeRequest {
                code: current_code(&setup.secret),
            }),
        )
        .await
        .unwrap()
        .0;
        (user, enabled.recovery_codes, enabled.session_token)
    }

    #[tokio::test]
    async fn the_password_alone_opens_nothing_once_two_factor_is_on() {
        let _server = handle_test_startup().await;
        let (user, recovery_codes, token) = user_with_two_factor().await;
        let users = app_state().user_auth_service;

        assert!(!users.verify_secret(&user, PASSWORD).unwrap());
        assert!(users.verify_secret(&user, &token).unwrap());
        // Sync apps that cannot ask for a code use the API key.
        assert!(
            users
                .verify_secret(&user, user.api_key.as_deref().unwrap())
                .unwrap()
        );

        assert_eq!(
            log_in(&user, PASSWORD, None).await,
            Err("TOTP_REQUIRED".to_string())
        );
        assert_eq!(
            log_in(&user, PASSWORD, Some("000000")).await.err(),
            Some("TOTP_INVALID".to_string())
        );
        assert!(
            log_in(&user, "wrong", Some(&recovery_codes[0]))
                .await
                .is_err()
        );

        let new_token = log_in(&user, PASSWORD, Some(&recovery_codes[1]))
            .await
            .unwrap()
            .unwrap();
        assert!(users.verify_secret(&user, &new_token).unwrap());
        // Checking a stored session at startup needs no code.
        assert_eq!(log_in(&user, &new_token, None).await, Ok(None));

        let status = get_two_factor(State(app_state()), Extension(user.clone()))
            .await
            .unwrap()
            .0;
        assert!(status.enabled);
        assert_eq!(status.recovery_codes_left, recovery_codes.len() - 1);
    }

    #[tokio::test]
    async fn turning_it_off_needs_password_and_code_and_ends_the_sessions() {
        let _server = handle_test_startup().await;
        let (user, recovery_codes, token) = user_with_two_factor().await;
        let disable = |password: &str, code: &str| {
            disable_two_factor(
                State(app_state()),
                Extension(user.clone()),
                Json(TwoFactorDisableRequest {
                    code: code.to_string(),
                    password: password.to_string(),
                }),
            )
        };

        assert!(disable("wrong", &recovery_codes[0]).await.is_err());
        assert!(disable(PASSWORD, "nope").await.is_err());
        disable(PASSWORD, &recovery_codes[0]).await.unwrap();

        let users = app_state().user_auth_service;
        assert!(users.verify_secret(&user, PASSWORD).unwrap());
        assert!(!users.verify_secret(&user, &token).unwrap());
        assert_eq!(log_in(&user, PASSWORD, None).await, Ok(None));
    }

    #[tokio::test]
    async fn only_admins_reset_someone_elses_two_factor() {
        let _server = handle_test_startup().await;
        let (user, _, _) = user_with_two_factor().await;
        let other = new_user(Role::User);
        let admin = new_user(Role::Admin);
        let reset = |requester: &User| {
            reset_two_factor(
                State(app_state()),
                Path(user.username.clone()),
                Extension(requester.clone()),
            )
        };

        assert!(reset(&other).await.is_err());
        assert!(
            app_state()
                .two_factor_service
                .status(user.id)
                .unwrap()
                .enabled
        );
        reset(&admin).await.unwrap();
        assert!(
            !app_state()
                .two_factor_service
                .status(user.id)
                .unwrap()
                .enabled
        );
    }

    #[tokio::test]
    async fn logging_out_ends_the_session() {
        let _server = handle_test_startup().await;
        let (user, _, token) = user_with_two_factor().await;
        let mut headers = HeaderMap::new();
        let basic =
            base64::engine::general_purpose::STANDARD.encode(format!("{}:{token}", user.username));
        headers.insert("Authorization", format!("Basic {basic}").parse().unwrap());

        logout(State(app_state()), headers).await.unwrap();
        assert!(
            !app_state()
                .user_auth_service
                .verify_secret(&user, &token)
                .unwrap()
        );
    }
}
