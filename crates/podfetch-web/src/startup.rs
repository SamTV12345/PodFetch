use crate::app_state::AppState;
use crate::auth_middleware::{
    handle_basic_auth, handle_no_auth, handle_oidc_auth, handle_proxy_auth,
};
use crate::controllers::agent_ws_controller::get_agent_ws_router;
use crate::controllers::cast_controller::get_cast_router;
use crate::controllers::discover_controller::get_discover_router;
use crate::controllers::episode_triage_controller::get_episode_triage_router;
use crate::controllers::event_controller::get_event_router;
use crate::controllers::file_hosting::podcast_serving;
use crate::controllers::gpodder_device_controller::get_gpodder_device_router;
use crate::controllers::manifest_controller::get_manifest_router;
use crate::controllers::mopidy_controller::get_mopidy_router;
use crate::controllers::notification_channel_controller::get_notification_channel_router;
use crate::controllers::notification_controller::get_notification_router;
use crate::controllers::playlist_controller::get_playlist_router;
use crate::controllers::podcast_controller::{get_podcast_router, proxy_podcast};
use crate::controllers::podcast_episode_controller::get_podcast_episode_router;
use crate::controllers::settings_controller::get_settings_router;
use crate::controllers::sponsorblock_controller::get_sponsorblock_router;
use crate::controllers::stats_controller::get_stats_router;
use crate::controllers::sys_info_controller::{get_public_config, get_sys_info_router, login};
use crate::controllers::tags_controller::get_tags_router;
use crate::controllers::transcript_controller::get_transcript_router;
use crate::controllers::two_factor_controller::get_two_factor_router;
use crate::controllers::user_controller::{get_invite, get_user_router, onboard_user};
use crate::controllers::watch_time_controller::get_watchtime_router;
use crate::controllers::websocket_controller::get_websocket_router;
use crate::routes::global_routes;
use crate::services::podcast::service::PodcastService;
use crate::services::settings::service::SettingsService;
use axum::Router;
use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::header;
use axum::middleware::from_fn_with_state;
use axum::response::{Html, IntoResponse, Redirect, Response};
use axum::routing::get;
use common_infrastructure::config::EnvironmentService;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use common_infrastructure::runtime::MAIN_ROOM;
use maud::{Markup, html};
use socketioxide::SocketIoBuilder;
use socketioxide::extract::SocketRef;
use tracing::info;

const CSS: &str = "css";
const JS: &str = "javascript";
use std::sync::OnceLock;
use tokio::fs;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use utoipa_rapidoc::RapiDoc;
use utoipa_redoc::{Redoc, Servable};
use utoipa_scalar::Scalar;
use utoipa_scalar::Servable as UtoipaServable;
use utoipa_swagger_ui::SwaggerUi;

use common_infrastructure::error::ErrorSeverity::Warning;
use podfetch_identity::services::user_auth::service::UserAuthService;
use std::sync::Arc;

fn start_audiobookshelf_file_watcher(state: &AppState) {
    if state.audiobookshelf_file_watcher.get().is_some() {
        return;
    }
    let watcher = Arc::new(
        podfetch_audiobooks::services::file_watcher::AudiobookFileWatcher::new(
            state.audiobookshelf_library_service.clone(),
            state.audiobookshelf_scanner.clone(),
        ),
    );
    if let Err(e) = watcher.start() {
        tracing::warn!("audiobookshelf file_watcher: failed to start: {e:?}");
        return;
    }
    let _ = state.audiobookshelf_file_watcher.set(watcher);
}

fn is_socket_authenticated(socket: &SocketRef, auth_service: &Arc<UserAuthService>) -> bool {
    let req_parts = socket.req_parts();
    let query = req_parts.uri.query().unwrap_or("");
    for param in query.split('&') {
        // Native PodFetch UI sends `apiKey=...`; audiobookshelf mobile apps send
        // `token=...` (the apps fall back to query when handshake auth is
        // unsupported by the transport).
        let candidate = param
            .strip_prefix("apiKey=")
            .or_else(|| param.strip_prefix("token="));
        if let Some(value) = candidate {
            let decoded = urlencoding::decode(value).unwrap_or_default();
            if auth_service.is_api_key_valid(&decoded) {
                return true;
            }
        }
    }
    false
}

pub fn run_poll(
    bus: &podfetch_events::EventBus,
    podcasts: &crate::services::podcast::service::PodcastService,
    feeds: &crate::feeds::FeedPipeline,
) -> Result<(), CustomError> {
    let podcast_result = podcasts.get_all_podcasts_raw()?;
    for podcast in podcast_result {
        if podcast.active {
            let podcast_clone = podcast.clone();
            let insert_result = feeds.refresh_episodes(&podcast);
            if let Err(e) = insert_result {
                tracing::error!(
                    "Could not insert new podcast episodes for podcast: {} with cause {}",
                    &podcast.name,
                    e
                );
                continue;
            }
            PodcastService::announce_refreshed(&podcast_clone, bus);
        }
    }
    Ok(())
}

/// The path prefix PodFetch is served under (empty when served at `/`).
fn sub_directory(environment: &EnvironmentService) -> &str {
    environment.sub_directory.as_deref().unwrap_or_default()
}

fn fix_links(environment: &EnvironmentService, content: &str) -> String {
    content.replace("/ui/", &format!("{}/ui/", sub_directory(environment)))
}

/// The UI's asset file names (js + css). The files don't change while the
/// server runs, so they are resolved once per application
/// (`AppState::index_assets`).
fn resolve_index_assets(assets: &OnceLock<(String, String)>) -> &(String, String) {
    assets.get_or_init(|| {
        let found_files = std::fs::read_dir("./static/assets/")
            .expect("the UI build must be present in ./static/assets/")
            .filter_map(Result::ok)
            .filter_map(|entry| entry.file_name().into_string().ok())
            .collect::<Vec<String>>();
        let js_file = found_files
            .iter()
            .find(|x| x.starts_with("index") && x.ends_with(".js"))
            .cloned()
            .expect("no index*.js asset found");
        let css_file = found_files
            .iter()
            .find(|x| x.starts_with("index") && x.ends_with(".css"))
            .cloned()
            .expect("no index*.css asset found");
        (js_file, css_file)
    })
}

pub fn transform_index_files(
    environment: &EnvironmentService,
    assets: &OnceLock<(String, String)>,
    headers: &http::HeaderMap,
) -> String {
    let dir = format!("{}/ui/", sub_directory(environment));
    let manifest_json_location = format!("{}/manifest.json", sub_directory(environment));
    let (js_file, css_file) = resolve_index_assets(assets);

    let resolved_server_url = crate::url_rewriting::resolve_server_url_from_headers(
        headers,
        environment.sub_directory.as_deref(),
    );
    let base_config = environment.get_config(&resolved_server_url);
    let public_config = crate::sys::get_public_config(base_config, &resolved_server_url, None);
    let config_string = serde_json::to_string(&public_config)
        .expect("the public config only contains JSON-serialisable values");

    let html: Markup = html! {
        html {
            head {
                meta charset="utf-8";
                meta name="viewport" content="width=device-width, initial-scale=1";
                title {"Podfetch"};
                link rel="icon" type="image/png" href="/ui/favicon.ico";
                link rel="manifest" href=(manifest_json_location);
                script type="module" crossorigin src=(format!("{dir}assets/{js_file}")) {};
                link rel="stylesheet" href=(format!("{dir}assets/{css_file}"));
            }
            body {
                div id="config" data-config=(config_string) {};
                div id="root" {};
                div id="modal" {};
                div id="modal1" {};
                div id="modal2" {};
                div id="confirm-modal" {};
            }
        }
    };
    html.0
}

#[utoipa::path(get, path = "/index.html")]
async fn index(State(state): State<AppState>, headers: http::HeaderMap) -> Html<String> {
    Html(transform_index_files(
        &state.environment,
        &state.index_assets,
        &headers,
    ))
}

pub fn get_ui_config(state: AppState) -> OpenApiRouter {
    OpenApiRouter::new().nest(
        "/ui/",
        OpenApiRouter::new()
            .routes(routes!(index))
            .fallback(handle_ui_access)
            .with_state(state),
    )
}

pub fn insert_default_settings_if_not_present(
    settings_service: &SettingsService,
) -> Result<(), CustomError> {
    let settings = settings_service.get_settings()?;
    match settings {
        Some(_) => {
            info!("Settings already present");
            Ok(())
        }
        None => {
            info!("No settings found, inserting default settings");
            settings_service.insert_default_settings_if_not_present()?;
            Ok(())
        }
    }
}

async fn handle_ui_access(
    State(state): State<AppState>,
    req: Request,
) -> Result<Response<Body>, CustomError> {
    let (req_parts, _) = req.into_parts();
    let path = req_parts.uri.path().to_string();
    let headers = req_parts.headers.clone();

    if path.contains("..") {
        return Err(CustomErrorInner::NotFound(Warning).into());
    }
    let mut file_path = format!("{}{}", "./static", path);

    let mut content = match fs::read(&file_path).await {
        Ok(e) => Ok::<Vec<u8>, CustomError>(e),
        Err(_) => {
            file_path = format!("{}{}", "./static", "/ui/index.html");
            Ok(
                transform_index_files(&state.environment, &state.index_assets, &headers)
                    .as_bytes()
                    .to_vec(),
            )
        }
    }?;
    let content_type = mime_guess::from_path(&file_path).first_or_octet_stream();

    let content_type = content_type.to_string();
    if content_type.contains(CSS) || content_type.contains(JS) {
        content = fix_links(&state.environment, &String::from_utf8_lossy(&content)).into_bytes();
    }

    Ok(([(header::CONTENT_TYPE, content_type)], content).into_response())
}

pub fn get_api_config(state: AppState) -> OpenApiRouter {
    use crate::controllers::podcast_controller::__path_proxy_podcast;
    use crate::controllers::podcast_controller::__path_proxy_podcast_with_path_api_key;
    use crate::controllers::podcast_controller::proxy_podcast_with_path_api_key;
    OpenApiRouter::new()
        .merge(get_ui_config(state.clone()))
        .merge(podcast_serving(state.clone()))
        .merge(get_manifest_router(state.clone()))
        .merge(get_websocket_router().with_state(state.clone()))
        .merge(
            OpenApiRouter::new()
                .routes(routes!(proxy_podcast))
                .routes(routes!(proxy_podcast_with_path_api_key))
                .with_state(state.clone()),
        )
        .nest("/api/v1", OpenApiRouter::new().merge(config(state)))
}

fn config(state: AppState) -> OpenApiRouter {
    use crate::controllers::sys_info_controller::__path_get_public_config;
    use crate::controllers::sys_info_controller::__path_login;
    use crate::controllers::transcript_controller::__path_get_transcript_file_with_api_key;
    use crate::controllers::transcript_controller::get_transcript_file_with_api_key;
    use crate::controllers::user_controller::__path_get_invite;
    use crate::controllers::user_controller::__path_onboard_user;
    OpenApiRouter::new()
        .routes(routes!(get_invite))
        .routes(routes!(onboard_user))
        .routes(routes!(get_public_config))
        .routes(routes!(login))
        // apiKey-only, like `proxy_podcast_with_path_api_key` below: this route
        // authenticates via the `{api_key}` path segment itself (checked inside
        // the handler), so it must stay OUTSIDE `get_private_api`'s
        // session-auth-gated router — feed-reader clients hit this URL (as
        // embedded in the generated RSS feed) with no login session at all.
        .routes(routes!(get_transcript_file_with_api_key))
        .with_state(state.clone())
        .merge(get_private_api(state))
}

fn get_private_api(state: AppState) -> OpenApiRouter {
    let mut router = OpenApiRouter::new()
        .merge(get_cast_router().with_state(state.clone()))
        .merge(get_gpodder_device_router().with_state(state.clone()))
        .merge(get_discover_router().with_state(state.clone()))
        .merge(get_playlist_router().with_state(state.clone()))
        .merge(get_podcast_router().with_state(state.clone()))
        .merge(get_sys_info_router().with_state(state.clone()))
        .merge(get_watchtime_router().with_state(state.clone()))
        .merge(get_stats_router().with_state(state.clone()))
        .merge(get_notification_router().with_state(state.clone()))
        .merge(get_notification_channel_router().with_state(state.clone()))
        .merge(get_event_router().with_state(state.clone()))
        .merge(get_podcast_episode_router().with_state(state.clone()))
        .merge(get_episode_triage_router().with_state(state.clone()))
        .merge(get_settings_router().with_state(state.clone()))
        .merge(get_sponsorblock_router().with_state(state.clone()))
        .merge(get_two_factor_router().with_state(state.clone()))
        .merge(get_tags_router().with_state(state.clone()))
        .merge(get_transcript_router().with_state(state.clone()))
        .merge(get_user_router().with_state(state.clone()));

    if state.environment.mopidy_integration_enabled {
        router = router.merge(get_mopidy_router().with_state(state.clone()));
    }

    if state.environment.http_basic {
        router.layer(from_fn_with_state(state.clone(), handle_basic_auth))
    } else if state.environment.oidc_configured {
        router.layer(from_fn_with_state(state.clone(), handle_oidc_auth))
    } else if state.environment.reverse_proxy {
        router.layer(from_fn_with_state(state.clone(), handle_proxy_auth))
    } else {
        router.layer(from_fn_with_state(state, handle_no_auth))
    }
}

/// Builds the full router (API, UI, socket.io, API docs) for `state`.
/// Bootstrapping the database is [`crate::application::Application::build`]'s job.
pub(crate) fn build_router(state: AppState) -> Router {
    let sub_dir = state
        .environment
        .sub_directory
        .clone()
        .unwrap_or("/".to_string());

    let ui_dir = format!("{sub_dir}/ui/");
    let (layer, io) = SocketIoBuilder::new().build_layer();
    let auth_service = state.user_auth_service.clone();
    let auth_service_main = state.user_auth_service.clone();
    let abs_login_service = state.audiobookshelf_login_service.clone();
    let abs_enabled = state.environment.audiobookshelf_integration_enabled;
    let any_auth_enabled = state.environment.any_auth_enabled;
    io.ns("/", move |socket: SocketRef| {
        let auth_service = auth_service.clone();
        let abs_login_service = abs_login_service.clone();
        async move {
            // Audiobookshelf mobile apps connect WITHOUT query auth and then
            // emit `socket.emit('auth', <token>)`. We install that handler
            // here so the default namespace serves both PodFetch's own UI
            // (query-auth-based) and the audiobookshelf clients (event-auth).
            if abs_enabled {
                crate::audiobookshelf_api::socket_io::gateway::install_auth_handler(
                    &socket,
                    abs_login_service.clone(),
                );
            }
            if any_auth_enabled && !is_socket_authenticated(&socket, &auth_service) {
                // Audiobookshelf clients arrive without query auth; give them a
                // grace window to send the `auth` event before disconnecting.
                if !abs_enabled {
                    tracing::warn!(
                        "Rejecting unauthenticated WebSocket connection {}",
                        socket.id
                    );
                    let _ = socket.disconnect();
                    return;
                }
                tracing::debug!(
                    "Socket {} connected unauthenticated; awaiting audiobookshelf `auth` event",
                    socket.id
                );
                return;
            }
            info!("Socket connected {}", socket.id);
        }
    });
    io.ns("/".to_owned() + MAIN_ROOM, move |socket: SocketRef| {
        let auth_service = auth_service_main.clone();
        async move {
            if any_auth_enabled && !is_socket_authenticated(&socket, &auth_service) {
                tracing::warn!(
                    "Rejecting unauthenticated WebSocket connection {} to main room",
                    socket.id
                );
                let _ = socket.disconnect();
                return;
            }
            info!("Socket connected to main room");
        }
    });
    if state.environment.audiobookshelf_integration_enabled {
        // Audiobookshelf event-based `auth` handler is installed in the `/`
        // namespace handler above (mobile apps don't connect to custom NSs).
        start_audiobookshelf_file_watcher(&state);
    }
    if state.environment.mopidy_integration_enabled && tokio::runtime::Handle::try_current().is_ok()
    {
        // Take the receiver once (try_lock is uncontended at startup) and spawn
        // the consumer that drives Mopidy status into the cast orchestrator.
        let rx = state
            .mopidy_event_rx
            .try_lock()
            .ok()
            .and_then(|mut guard| guard.take());
        if let Some(rx) = rx {
            crate::services::mopidy::consumer::spawn_status_consumer(state.clone(), rx);
        }
    }
    state.broadcaster.attach(io);

    let api_config = get_api_config(state.clone());
    let agent_ws_router = get_agent_ws_router().with_state(state.clone());
    let (router, api) = OpenApiRouter::new()
        .merge(global_routes(state, api_config))
        .route("/", get(Redirect::to(&ui_dir)))
        .split_for_parts();
    router
        .merge(agent_ws_router)
        .merge(SwaggerUi::new("/swagger-ui").url("/api-docs/openapi.json", api.clone()))
        .merge(Redoc::with_url("/redoc", api.clone()))
        .merge(RapiDoc::new("/api-docs/openapi.json").path("/rapidoc"))
        .merge(Scalar::with_url("/scalar", api))
        .layer(layer)
        .layer(axum::middleware::from_fn(http_request_logger))
        .layer(tower_http::trace::TraceLayer::new_for_http())
}

/// Query parameters that carry credentials and must never reach the log.
const SECRET_QUERY_PARAMS: [&str; 3] = ["apiKey", "api_key", "token"];

/// Replaces the value of every credential query parameter, and the path
/// segment that follows an `apiKey` segment (`/rss/apiKey/<key>`), with `***`.
/// The rest of the path and all other parameters stay untouched.
fn redact_secrets(path_and_query: &str) -> String {
    let (path, query) = match path_and_query.split_once('?') {
        Some((path, query)) => (path, Some(query)),
        None => (path_and_query, None),
    };
    let mut after_api_key = false;
    let path = path
        .split('/')
        .map(|segment| {
            let redact = std::mem::replace(&mut after_api_key, segment == "apiKey");
            if redact { "***" } else { segment }
        })
        .collect::<Vec<_>>()
        .join("/");
    let Some(query) = query else {
        return path;
    };
    let query = query
        .split('&')
        .map(|param| match param.split_once('=') {
            Some((key, _)) if SECRET_QUERY_PARAMS.contains(&key) => format!("{key}=***"),
            _ => param.to_string(),
        })
        .collect::<Vec<_>>()
        .join("&");
    format!("{path}?{query}")
}

/// Logs every HTTP request as one line with method + path + status + latency.
/// Goes in front of `TraceLayer` so the message includes the path directly
/// (TraceLayer puts the URI in a span; the default subscriber doesn't
/// render span fields, so the message alone would be path-less).
async fn http_request_logger(req: Request, next: axum::middleware::Next) -> Response {
    let method = req.method().clone();
    let uri = req.uri().clone();
    let started = std::time::Instant::now();
    let response = next.run(req).await;
    let elapsed_ms = started.elapsed().as_millis();
    let status = response.status().as_u16();
    let path_and_query = redact_secrets(
        uri.path_and_query()
            .map_or(uri.path(), http::uri::PathAndQuery::as_str),
    );
    if status >= 500 {
        tracing::error!("{method} {path_and_query} -> {status} in {elapsed_ms}ms");
    } else if status >= 400 {
        tracing::warn!("{method} {path_and_query} -> {status} in {elapsed_ms}ms");
    } else {
        tracing::info!("{method} {path_and_query} -> {status} in {elapsed_ms}ms");
    }
    response
}

#[cfg(test)]
mod tests {
    use super::redact_secrets;

    #[test]
    fn redact_no_query() {
        assert_eq!(redact_secrets("/api/v1/podcasts"), "/api/v1/podcasts");
    }

    #[test]
    fn redact_query_without_secrets() {
        assert_eq!(
            redact_secrets("/proxy/podcast?episodeId=abc&page=2"),
            "/proxy/podcast?episodeId=abc&page=2"
        );
    }

    #[test]
    fn redact_first_param() {
        assert_eq!(
            redact_secrets("/socket.io/?apiKey=secret&EIO=4&transport=polling"),
            "/socket.io/?apiKey=***&EIO=4&transport=polling"
        );
    }

    #[test]
    fn redact_middle_param() {
        assert_eq!(
            redact_secrets("/rss/1?a=1&apiKey=secret&b=2"),
            "/rss/1?a=1&apiKey=***&b=2"
        );
    }

    #[test]
    fn redact_last_param() {
        assert_eq!(
            redact_secrets("/api/items?limit=5&token=secret"),
            "/api/items?limit=5&token=***"
        );
    }

    #[test]
    fn redact_empty_value() {
        assert_eq!(
            redact_secrets("/rss/1?apiKey=&a=1"),
            "/rss/1?apiKey=***&a=1"
        );
    }

    #[test]
    fn redact_multiple_secrets() {
        assert_eq!(
            redact_secrets("/x?apiKey=one&a=1&token=two&api_key=three"),
            "/x?apiKey=***&a=1&token=***&api_key=***"
        );
    }

    #[test]
    fn redact_keeps_similar_names() {
        assert_eq!(
            redact_secrets("/x?tokenType=a&myapiKey=b"),
            "/x?tokenType=a&myapiKey=b"
        );
    }

    #[test]
    fn redact_rss_path_with_and_without_id() {
        assert_eq!(redact_secrets("/rss/apiKey/abc/5"), "/rss/apiKey/***/5");
        assert_eq!(redact_secrets("/rss/apiKey/abc"), "/rss/apiKey/***");
    }

    #[test]
    fn redact_proxy_path_with_query() {
        assert_eq!(
            redact_secrets("/proxy/podcast/apiKey/abc?episodeId=1"),
            "/proxy/podcast/apiKey/***?episodeId=1"
        );
    }

    #[test]
    fn redact_transcript_path() {
        assert_eq!(
            redact_secrets("/api/v1/podcasts/episodes/e1/transcripts/t1/file/apiKey/abc"),
            "/api/v1/podcasts/episodes/e1/transcripts/t1/file/apiKey/***"
        );
    }

    #[test]
    fn redact_path_and_query_together() {
        assert_eq!(
            redact_secrets("/rss/apiKey/abc/5?token=two&a=1"),
            "/rss/apiKey/***/5?token=***&a=1"
        );
    }

    #[test]
    fn redact_trailing_api_key_segment() {
        assert_eq!(redact_secrets("/rss/apiKey"), "/rss/apiKey");
        assert_eq!(redact_secrets("/rss/apiKey/"), "/rss/apiKey/***");
    }

    #[test]
    fn redact_path_exact_segment_only() {
        assert_eq!(
            redact_secrets("/rss/apiKeys/abc/myapiKey/def"),
            "/rss/apiKeys/abc/myapiKey/def"
        );
    }
}
