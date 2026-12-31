use crate::app_state::AppState;
use crate::auth_middleware::FeedApiKey;
use crate::services::episode_scan::service::EpisodeScanServiceImpl;
use crate::settings::{
    self, Mode, OpmlError, OpmlPodcast, RescanError, Setting, SettingsControllerError,
    UpdateNameSettings,
};
use crate::url_rewriting::resolve_server_url_from_headers;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::http::Response;
use axum::{Extension, Json};
use podfetch_identity::api::Principal;
use podfetch_media::rescan::{RescanApplyStats, RescanOptions};
use reqwest::StatusCode;

#[utoipa::path(
get,
path="/settings",
operation_id="get_app_settings",
responses(
(status = 200, description = "Gets the current settings", body=Setting)),
tag="podcast_episodes"
)]
pub async fn get_settings(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<Setting>, CustomError> {
    settings::get_settings(state.settings_service.as_ref(), requester.is_admin())
        .map(Json)
        .map_err(map_settings_controller_error)
}

#[utoipa::path(
    post,
    path="/settings/rescan-episodes",
    request_body=RescanOptions,
    responses(
(status = 200, description = "Rescans all episodes for metadata")),
    tag="podcast_episodes"
)]
pub async fn rescan_episodes(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    body: Option<Json<RescanOptions>>,
) -> Result<(), CustomError> {
    if !requester.is_admin() {
        return Err(map_rescan_error(RescanError::<CustomError>::Forbidden));
    }
    let opts = body.map_or_default(|Json(o)| o);

    let scan_service = EpisodeScanServiceImpl::new(
        std::sync::Arc::new(
            podfetch_catalog::persistence::chapter::PodcastEpisodeChapterRepositoryImpl::new(
                state.database.clone(),
            ),
        ),
        state.episodes.clone(),
    );
    let chapter_stats =
        settings::rescan_episodes(&scan_service, requester.is_admin()).map_err(map_rescan_error)?;

    let apply_stats = if opts.any_enabled() {
        apply_settings_to_downloaded_episodes(&state, &state.media.rescanner, &opts)?
    } else {
        RescanApplyStats::default()
    };

    tracing::info!(
        "Rescan complete: {} scanned, {} chapters, {} skipped, {} chapter-errors, \
         {} renamed, {} transcoded, {} covers consolidated, {} metadata refreshed, {} apply-errors",
        chapter_stats.episodes_scanned,
        chapter_stats.chapters_saved,
        chapter_stats.skipped,
        chapter_stats.errors,
        apply_stats.renamed,
        apply_stats.transcoded,
        apply_stats.covers_consolidated,
        apply_stats.metadata_refreshed,
        apply_stats.errors,
    );
    Ok(())
}

fn apply_settings_to_downloaded_episodes(
    state: &AppState,
    rescanner: &podfetch_media::rescan::EpisodeRescanner,
    opts: &RescanOptions,
) -> Result<RescanApplyStats, CustomError> {
    let mut apply_stats = RescanApplyStats::default();
    let mut last_id = uuid::Uuid::nil();
    loop {
        let page = state.episodes.get_nth_page_of_podcast_episodes(last_id)?;
        if page.is_empty() {
            break;
        }
        for episode in &page {
            if episode.file_episode_path.is_none() {
                continue;
            }
            if let Err(err) = rescanner.apply_to_episode(
                &crate::media::media_episode(episode),
                opts,
                &mut apply_stats,
            ) {
                tracing::error!("apply_to_episode failed for {}: {err}", episode.episode_id);
                apply_stats.errors += 1;
            }
        }
        last_id = page
            .last()
            .and_then(|e| uuid::Uuid::parse_str(&e.id).ok())
            .unwrap_or(last_id);
    }
    Ok(apply_stats)
}

#[utoipa::path(
put,
path="/settings",
request_body=Setting,
responses(
(status = 200, description = "Updates the current settings", body = Setting)),
tag="settings"
)]
pub async fn update_settings(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Json(settings): Json<Setting>,
) -> Result<Json<Setting>, CustomError> {
    settings::update_settings(
        state.settings_service.as_ref(),
        requester.is_admin(),
        settings,
    )
    .map(Json)
    .map_err(map_settings_controller_error)
}

#[utoipa::path(
put,
path="/settings/runcleanup",
responses(
(status = 200, description = "Runs a cleanup of old episodes")),
tag="settings"
)]
pub async fn run_cleanup(
    State(state): State<AppState>,
    requester: Extension<Principal>,
) -> Result<StatusCode, CustomError> {
    let settings =
        settings::cleanup_settings(state.settings_service.as_ref(), requester.is_admin())
            .map_err(map_settings_controller_error)?;
    let state = state.clone();
    tokio::task::spawn_blocking(move || {
        crate::media::cleanup_old_episodes(&state, settings.auto_cleanup_days);
    })
    .await
    .map_err(|e| {
        tracing::error!("Cleanup task failed: {e}");
        CustomError::from(common_infrastructure::error::CustomErrorInner::Unknown(
            common_infrastructure::error::ErrorSeverity::Error,
        ))
    })?;
    Ok(StatusCode::OK)
}

#[utoipa::path(
get,
path="/settings/opml/{type_of}",
responses(
(status = 200, description = "Gets the podcasts in opml format", body = String)),
tag="settings"
)]
pub async fn get_opml(
    State(state): State<AppState>,
    Extension(_requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    Path(type_of): Path<String>,
    headers: HeaderMap,
) -> Result<Response<String>, CustomError> {
    let podcasts_found = state
        .podcasts
        .get_all_podcasts_raw()?
        .into_iter()
        .map(|podcast| OpmlPodcast {
            id: podcast.id,
            name: podcast.name,
            summary: podcast.summary,
            rssfeed: podcast.rssfeed,
        })
        .collect();
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let xml = settings::build_opml(
        podcasts_found,
        Mode::from(type_of),
        api_key.as_deref(),
        state.environment.any_auth_enabled,
        &server_url,
    )
    .map_err(map_opml_error)?;
    let mut response = Response::new(xml);
    response.headers_mut().insert(
        axum::http::header::CONTENT_TYPE,
        axum::http::HeaderValue::from_static("application/xml"),
    );
    Ok(response)
}

#[utoipa::path(
put,
path="/settings/name",
responses(
(status = 200, description = "Updates the name settings", body = Setting)),
tag="settings",
request_body=UpdateNameSettings
)]
pub async fn update_name(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Json(update_information): Json<UpdateNameSettings>,
) -> Result<Json<Setting>, CustomError> {
    settings::update_name(
        state.settings_service.as_ref(),
        requester.is_admin(),
        update_information,
    )
    .map(Json)
    .map_err(map_settings_controller_error)
}

use common_infrastructure::error::ErrorSeverity::{Critical, Debug, Error, Warning};
use common_infrastructure::error::{CustomError, CustomErrorInner};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

fn map_settings_controller_error(error: SettingsControllerError<CustomError>) -> CustomError {
    match error {
        SettingsControllerError::Forbidden => CustomErrorInner::Forbidden(Warning).into(),
        SettingsControllerError::NotFound => CustomErrorInner::NotFound(Debug).into(),
        SettingsControllerError::Service(error) => error,
    }
}

fn map_rescan_error(error: RescanError<CustomError>) -> CustomError {
    match error {
        RescanError::Forbidden => CustomErrorInner::Forbidden(Warning).into(),
        RescanError::UnsupportedFormat => {
            CustomErrorInner::Conflict("Unsupported file format".to_string(), Error).into()
        }
        RescanError::Service(error) => error,
    }
}

fn map_opml_error(error: OpmlError) -> CustomError {
    match error {
        OpmlError::ApiKeyRequired => {
            CustomErrorInner::UnAuthorized("Please generate an api key".to_string(), Critical)
                .into()
        }
        OpmlError::Xml(_) => CustomErrorInner::Unknown(Error).into(),
    }
}

pub fn get_settings_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_settings))
        .routes(routes!(update_settings))
        .routes(routes!(run_cleanup))
        .routes(routes!(get_opml))
        .routes(routes!(update_name))
        .routes(routes!(rescan_episodes))
}

#[cfg(test)]
mod tests {
    use crate::app_state::AppState;
    use crate::settings::{ReplacementStrategy, Setting};
    use crate::test_support::tests::handle_test_startup;
    use crate::test_support::tests::test_connection as get_connection;
    use crate::test_utils::test_builder::user_test_builder::tests::UserTestDataBuilder;
    use axum::Extension;
    use axum::Json;
    use axum::extract::State;
    use common_infrastructure::error::CustomErrorInner;
    use diesel::RunQueryDsl;
    use podfetch_identity::api::Principal;
    use podfetch_persistence::schema::settings::dsl as s_dsl;
    use serde_json::json;

    fn assert_client_error_status(status: u16) {
        assert!(
            (400..500).contains(&status),
            "expected 4xx status, got {status}"
        );
    }

    fn non_admin_user() -> podfetch_identity::domain::user::User {
        UserTestDataBuilder::new().build()
    }

    fn app_state() -> AppState {
        crate::test_support::tests::app_state()
    }

    #[tokio::test]
    async fn test_get_settings_returns_defaults() {
        let server = handle_test_startup().await;

        let response = server.test_server.get("/api/v1/settings").await;
        assert_eq!(response.status_code(), 200);

        let settings = response.json::<Setting>();
        assert!(uuid::Uuid::parse_str(&settings.id).is_ok());
        assert!(settings.auto_download);
        assert!(settings.auto_update);
    }

    #[tokio::test]
    async fn test_update_name_updates_settings_values() {
        let server = handle_test_startup().await;

        let update_response = server
            .test_server
            .put("/api/v1/settings/name")
            .json(&json!({
                "useExistingFilename": true,
                "replaceInvalidCharacters": true,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}-{episodeDate}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": true
            }))
            .await;
        assert_eq!(update_response.status_code(), 200);
        let updated = update_response.json::<Setting>();
        assert!(updated.use_existing_filename);
        assert!(updated.replace_invalid_characters);
        assert_eq!(updated.replacement_strategy, "replace-with-dash");
        assert_eq!(updated.episode_format, "{episodeTitle}-{episodeDate}");
        assert_eq!(updated.podcast_format, "{podcastTitle}");
        assert!(updated.direct_paths);

        let get_response = server.test_server.get("/api/v1/settings").await;
        assert_eq!(get_response.status_code(), 200);
        let persisted = get_response.json::<Setting>();
        assert_eq!(persisted.replacement_strategy, "replace-with-dash");
        assert_eq!(persisted.episode_format, "{episodeTitle}-{episodeDate}");
        assert_eq!(persisted.podcast_format, "{podcastTitle}");
    }

    #[tokio::test]
    async fn test_get_opml_local_returns_xml() {
        let server = handle_test_startup().await;

        let response = server.test_server.get("/api/v1/settings/opml/local").await;
        assert_eq!(response.status_code(), 200);
        assert_eq!(response.maybe_content_type().unwrap(), "application/xml");
        let xml = response.text();
        assert!(xml.contains("<opml"));
        assert!(xml.contains("PodFetch Feed Export"));
    }

    #[tokio::test]
    async fn test_update_settings_persists_values() {
        let server = handle_test_startup().await;

        let update_response = server
            .test_server
            .put("/api/v1/settings")
            .json(&json!({
                "id": uuid::Uuid::nil().to_string(),
                "autoDownload": false,
                "autoUpdate": false,
                "autoCleanup": true,
                "autoCleanupDays": 14,
                "podcastPrefill": 25,
                "replaceInvalidCharacters": true,
                "useExistingFilename": true,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": true,
                "autoTranscodeOpus": false,
                "useOneCoverForAllEpisodes": false
            }))
            .await;
        assert_eq!(update_response.status_code(), 200);
        let updated = update_response.json::<Setting>();
        assert!(!updated.auto_download);
        assert!(!updated.auto_update);
        assert!(updated.auto_cleanup);
        assert_eq!(updated.auto_cleanup_days, 14);
        assert!(updated.direct_paths);

        let get_response = server.test_server.get("/api/v1/settings").await;
        assert_eq!(get_response.status_code(), 200);
        let persisted = get_response.json::<Setting>();
        assert!(!persisted.auto_download);
        assert!(!persisted.auto_update);
        assert!(persisted.auto_cleanup);
        assert_eq!(persisted.auto_cleanup_days, 14);
    }

    #[tokio::test]
    async fn test_new_boolean_settings_persist_when_enabled() {
        let server = handle_test_startup().await;

        let update_response = server
            .test_server
            .put("/api/v1/settings")
            .json(&json!({
                "id": uuid::Uuid::nil().to_string(),
                "autoDownload": true,
                "autoUpdate": true,
                "autoCleanup": true,
                "autoCleanupDays": 30,
                "podcastPrefill": 5,
                "replaceInvalidCharacters": false,
                "useExistingFilename": false,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false,
                "autoTranscodeOpus": true,
                "useOneCoverForAllEpisodes": true
            }))
            .await;
        assert_eq!(update_response.status_code(), 200);
        let updated = update_response.json::<Setting>();
        assert!(
            updated.auto_transcode_opus,
            "autoTranscodeOpus should be true in PUT response"
        );
        assert!(
            updated.use_one_cover_for_all_episodes,
            "useOneCoverForAllEpisodes should be true in PUT response"
        );

        let get_response = server.test_server.get("/api/v1/settings").await;
        assert_eq!(get_response.status_code(), 200);
        let persisted = get_response.json::<Setting>();
        assert!(
            persisted.auto_transcode_opus,
            "autoTranscodeOpus should persist as true after GET"
        );
        assert!(
            persisted.use_one_cover_for_all_episodes,
            "useOneCoverForAllEpisodes should persist as true after GET"
        );
    }

    #[tokio::test]
    async fn test_max_parallel_downloads_defaults_persists_and_tolerates_omission() {
        let server = handle_test_startup().await;

        // Seeded default is 3.
        let default_get = server.test_server.get("/api/v1/settings").await;
        assert_eq!(default_get.status_code(), 200);
        assert_eq!(default_get.json::<Setting>().max_parallel_downloads, 3);

        // Updating to 1 round-trips.
        let updated = server
            .test_server
            .put("/api/v1/settings")
            .json(&json!({
                "id": uuid::Uuid::nil().to_string(),
                "autoDownload": true,
                "autoUpdate": true,
                "autoCleanup": true,
                "autoCleanupDays": 30,
                "podcastPrefill": 5,
                "replaceInvalidCharacters": false,
                "useExistingFilename": false,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false,
                "autoTranscodeOpus": false,
                "useOneCoverForAllEpisodes": false,
                "maxParallelDownloads": 1
            }))
            .await;
        assert_eq!(updated.status_code(), 200);
        assert_eq!(updated.json::<Setting>().max_parallel_downloads, 1);
        assert_eq!(
            server
                .test_server
                .get("/api/v1/settings")
                .await
                .json::<Setting>()
                .max_parallel_downloads,
            1
        );

        // Backward compatibility: a body that omits the field still succeeds
        // (serde default of 3), so older clients keep working.
        let legacy = server
            .test_server
            .put("/api/v1/settings")
            .json(&json!({
                "id": uuid::Uuid::nil().to_string(),
                "autoDownload": true,
                "autoUpdate": true,
                "autoCleanup": true,
                "autoCleanupDays": 30,
                "podcastPrefill": 5,
                "replaceInvalidCharacters": false,
                "useExistingFilename": false,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false,
                "autoTranscodeOpus": false,
                "useOneCoverForAllEpisodes": false
            }))
            .await;
        assert_eq!(legacy.status_code(), 200);
        assert_eq!(legacy.json::<Setting>().max_parallel_downloads, 3);
    }

    #[tokio::test]
    async fn loudness_normalisation_is_off_until_it_is_turned_on() {
        let server = handle_test_startup().await;
        let mut body: serde_json::Value = server.test_server.get("/api/v1/settings").await.json();
        assert_eq!(body["normalizeLoudness"], json!(false));

        body["normalizeLoudness"] = json!(true);
        let updated = server.test_server.put("/api/v1/settings").json(&body).await;
        assert_eq!(updated.status_code(), 200);

        let stored: serde_json::Value = server.test_server.get("/api/v1/settings").await.json();
        assert_eq!(stored["normalizeLoudness"], json!(true));
    }

    #[tokio::test]
    async fn the_first_episode_number_is_0_until_it_is_set() {
        let server = handle_test_startup().await;
        let mut settings = server
            .test_server
            .get("/api/v1/settings")
            .await
            .json::<Setting>();
        assert_eq!(settings.first_episode_number, 0);

        settings.first_episode_number = 1;
        let set = server
            .test_server
            .put("/api/v1/settings")
            .json(&settings)
            .await;
        assert_eq!(set.status_code(), 200);
        let read = server.test_server.get("/api/v1/settings").await;
        assert_eq!(read.json::<Setting>().first_episode_number, 1);
    }

    #[tokio::test]
    async fn the_polling_interval_is_set_in_the_settings_and_null_means_the_default() {
        let server = handle_test_startup().await;
        let body = |interval: serde_json::Value| {
            json!({
                "id": uuid::Uuid::nil().to_string(),
                "autoDownload": true,
                "autoUpdate": true,
                "autoCleanup": true,
                "autoCleanupDays": 30,
                "podcastPrefill": 5,
                "replaceInvalidCharacters": false,
                "useExistingFilename": false,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false,
                "autoTranscodeOpus": false,
                "useOneCoverForAllEpisodes": false,
                "pollingInterval": interval
            })
        };

        let fresh = server.test_server.get("/api/v1/settings").await;
        assert_eq!(fresh.json::<Setting>().polling_interval, None);

        let set = server
            .test_server
            .put("/api/v1/settings")
            .json(&body(json!(60)))
            .await;
        assert_eq!(set.status_code(), 200);
        let read = server.test_server.get("/api/v1/settings").await;
        assert_eq!(read.json::<Setting>().polling_interval, Some(60));

        let reset = server
            .test_server
            .put("/api/v1/settings")
            .json(&body(json!(null)))
            .await;
        assert_eq!(reset.status_code(), 200);
        let read = server.test_server.get("/api/v1/settings").await;
        assert_eq!(read.json::<Setting>().polling_interval, None);
    }

    #[tokio::test]
    async fn the_user_agent_is_a_browsers_until_one_is_set() {
        use common_infrastructure::http::browser_user_agent;

        let server = handle_test_startup().await;
        let in_effect = || app_state().settings_service.user_agent();
        let save = async |name: serde_json::Value| {
            let mut settings: serde_json::Value =
                server.test_server.get("/api/v1/settings").await.json();
            settings["userAgent"] = name;
            server
                .test_server
                .put("/api/v1/settings")
                .json(&settings)
                .await
        };
        let stored = async || {
            let read = server.test_server.get("/api/v1/settings").await;
            read.json::<Setting>().user_agent
        };

        assert_eq!(stored().await, None);
        assert_eq!(in_effect(), browser_user_agent());

        assert_eq!(save(json!(" PodFetch/6 ")).await.status_code(), 200);
        assert_eq!(stored().await.as_deref(), Some("PodFetch/6"));
        assert_eq!(in_effect(), "PodFetch/6");

        // Can't be sent as a header: refused, the old one stays.
        for broken in ["a\r\nX-Admin: 1", "Käse"] {
            assert_eq!(save(json!(broken)).await.status_code(), 400, "{broken}");
        }
        assert_eq!(stored().await.as_deref(), Some("PodFetch/6"));

        assert_eq!(save(json!("  ")).await.status_code(), 200);
        assert_eq!(stored().await, None);
        assert_eq!(in_effect(), browser_user_agent());
    }

    #[tokio::test]
    async fn test_update_settings_rejects_invalid_payload() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .put("/api/v1/settings")
            .json(&json!({
                "id": 1,
                "autoDownload": "nope",
                "autoUpdate": true,
                "autoCleanup": true,
                "autoCleanupDays": 7,
                "podcastPrefill": 10,
                "replaceInvalidCharacters": false,
                "useExistingFilename": false,
                "replacementStrategy": "remove",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false
            }))
            .await;

        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_update_name_rejects_invalid_replacement_strategy() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .put("/api/v1/settings/name")
            .json(&json!({
                "useExistingFilename": true,
                "replaceInvalidCharacters": true,
                "replacementStrategy": "invalid-value",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false
            }))
            .await;

        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_run_cleanup_and_rescan_endpoints_return_ok() {
        let server = handle_test_startup().await;

        let cleanup_response = server.test_server.put("/api/v1/settings/runcleanup").await;
        assert_eq!(cleanup_response.status_code(), 200);

        let rescan_response = server
            .test_server
            .post("/api/v1/settings/rescan-episodes")
            .await;
        assert_eq!(rescan_response.status_code(), 200);
    }

    #[tokio::test]
    async fn test_get_settings_returns_not_found_when_settings_missing() {
        let server = handle_test_startup().await;

        diesel::delete(s_dsl::settings)
            .execute(&mut get_connection())
            .unwrap();

        let response = server.test_server.get("/api/v1/settings").await;
        assert_eq!(response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_admin_settings_handlers_return_forbidden_for_non_admin_user() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let user = non_admin_user();

        let get_result = super::get_settings(
            State(app_state()),
            Extension(Principal::from(&user.clone())),
        )
        .await;
        match get_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for get_settings"),
        }

        let run_cleanup_result = super::run_cleanup(
            State(app_state()),
            Extension(Principal::from(&user.clone())),
        )
        .await;
        match run_cleanup_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for run_cleanup"),
        }

        let update_result = super::update_settings(
            State(app_state()),
            Extension(Principal::from(&user.clone())),
            Json(Setting {
                id: uuid::Uuid::new_v4().to_string(),
                episode_numbering: false,
                auto_download: true,
                auto_update: true,
                auto_cleanup: false,
                auto_cleanup_days: 10,
                podcast_prefill: 12,
                replace_invalid_characters: false,
                use_existing_filename: false,
                replacement_strategy: "remove".to_string(),
                episode_format: "{episodeTitle}".to_string(),
                podcast_format: "{podcastTitle}".to_string(),
                direct_paths: false,
                auto_transcode_opus: false,
                use_one_cover_for_all_episodes: false,
                max_parallel_downloads: 3,
                sponsorblock_enabled: true,
                nfo_format: "off".to_string(),
                cover_filename: "image".to_string(),
                polling_interval: None,
                normalize_loudness: false,
                first_episode_number: 0,
                user_agent: None,
            }),
        )
        .await;
        match update_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for update_settings"),
        }

        let update_name_result = super::update_name(
            State(app_state()),
            Extension(Principal::from(&user.clone())),
            Json(super::UpdateNameSettings {
                use_existing_filename: true,
                replace_invalid_characters: true,
                replacement_strategy: ReplacementStrategy::ReplaceWithDash,
                episode_format: "{episodeTitle}".to_string(),
                podcast_format: "{podcastTitle}".to_string(),
                direct_paths: false,
            }),
        )
        .await;
        match update_name_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for update_name"),
        }

        let rescan_result = super::rescan_episodes(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&user)),
            None,
        )
        .await;
        match rescan_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for rescan_episodes"),
        }
    }

    #[tokio::test]
    async fn test_settings_endpoints_return_client_error_for_wrong_http_methods() {
        let server = handle_test_startup().await;

        let post_settings = server.test_server.post("/api/v1/settings").await;
        assert_client_error_status(post_settings.status_code().as_u16());

        let get_update_name = server.test_server.get("/api/v1/settings/name").await;
        assert_client_error_status(get_update_name.status_code().as_u16());

        let post_run_cleanup = server.test_server.post("/api/v1/settings/runcleanup").await;
        assert_client_error_status(post_run_cleanup.status_code().as_u16());

        let get_rescan = server
            .test_server
            .get("/api/v1/settings/rescan-episodes")
            .await;
        assert_client_error_status(get_rescan.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_settings_endpoints_return_not_found_for_invalid_paths() {
        let server = handle_test_startup().await;

        let wrong_base = server.test_server.get("/api/v1/setting").await;
        assert_eq!(wrong_base.status_code(), 404);

        let typo_route = server.test_server.get("/api/v1/settings/runcleanups").await;
        assert_eq!(typo_route.status_code(), 404);

        let extra_segment = server
            .test_server
            .get("/api/v1/settings/opml/local/extra")
            .await;
        assert_eq!(extra_segment.status_code(), 404);
    }

    #[tokio::test]
    async fn test_sponsorblock_enabled_defaults_persists_and_tolerates_omission() {
        let server = handle_test_startup().await;

        // Seeded default is true.
        let default_get = server.test_server.get("/api/v1/settings").await;
        assert_eq!(default_get.status_code(), 200);
        assert!(default_get.json::<Setting>().sponsorblock_enabled);

        // Updating to false round-trips.
        let updated = server
            .test_server
            .put("/api/v1/settings")
            .json(&json!({
                "id": uuid::Uuid::nil().to_string(),
                "autoDownload": true,
                "autoUpdate": true,
                "autoCleanup": true,
                "autoCleanupDays": 30,
                "podcastPrefill": 5,
                "replaceInvalidCharacters": false,
                "useExistingFilename": false,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false,
                "autoTranscodeOpus": false,
                "useOneCoverForAllEpisodes": false,
                "maxParallelDownloads": 3,
                "sponsorblockEnabled": false
            }))
            .await;
        assert_eq!(updated.status_code(), 200);
        assert!(!updated.json::<Setting>().sponsorblock_enabled);

        // Backward compatibility: omitting the field defaults to true.
        let legacy = server
            .test_server
            .put("/api/v1/settings")
            .json(&json!({
                "id": uuid::Uuid::nil().to_string(),
                "autoDownload": true,
                "autoUpdate": true,
                "autoCleanup": true,
                "autoCleanupDays": 30,
                "podcastPrefill": 5,
                "replaceInvalidCharacters": false,
                "useExistingFilename": false,
                "replacementStrategy": "replace-with-dash",
                "episodeFormat": "{episodeTitle}",
                "podcastFormat": "{podcastTitle}",
                "directPaths": false,
                "autoTranscodeOpus": false,
                "useOneCoverForAllEpisodes": false,
                "maxParallelDownloads": 3
            }))
            .await;
        assert_eq!(legacy.status_code(), 200);
        assert!(legacy.json::<Setting>().sponsorblock_enabled);
    }
}
