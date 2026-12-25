use crate::app_state::AppState;
use crate::auth_middleware::FeedApiKey;
use crate::history::EpisodeDto;
use crate::podcast::PodcastDto;
use crate::podcast_episode_dto::PodcastEpisodeDto;
use crate::watchtime::{
    self, PodcastWatchedEpisodeModelWithPodcastEpisode, PodcastWatchedPostModel,
    WatchtimeControllerError,
};
use axum::extract::State;
use axum::extract::{Path, Query};
use axum::http::HeaderMap;
use axum::{Extension, Json};
use chrono::NaiveDateTime;
use podfetch_identity::api::Principal;
use podfetch_listening::domain::episode::LastPlayedPage;
use reqwest::StatusCode;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::url_rewriting::resolve_server_url_from_headers;
use common_infrastructure::error::ErrorSeverity::Debug;
use common_infrastructure::error::{CustomError, CustomErrorInner};

pub type LastWatchedItem =
    PodcastWatchedEpisodeModelWithPodcastEpisode<PodcastEpisodeDto, PodcastDto, EpisodeDto>;

const DEFAULT_PAGE_SIZE: i64 = 30;
const MAX_PAGE_SIZE: i64 = 100;

#[derive(Debug, serde::Deserialize, utoipa::IntoParams)]
#[serde(rename_all = "camelCase")]
#[into_params(parameter_in = Query)]
pub struct LastWatchedQuery {
    /// Exclusive cursor: the `episode.timestamp` of the last item of the
    /// previous page.
    pub last_timestamp: Option<NaiveDateTime>,
    /// Page size. Defaults to 30, capped at 100. A page can be longer when
    /// several episodes share its last timestamp; a shorter one is the last.
    pub limit: Option<i64>,
    /// Only episodes that were started but not finished.
    pub in_progress: Option<bool>,
}

impl From<LastWatchedQuery> for LastPlayedPage {
    fn from(query: LastWatchedQuery) -> Self {
        Self {
            before: query.last_timestamp,
            limit: query
                .limit
                .unwrap_or(DEFAULT_PAGE_SIZE)
                .clamp(1, MAX_PAGE_SIZE),
            in_progress: query.in_progress.unwrap_or(false),
        }
    }
}

#[utoipa::path(
post,
path="/podcasts/episode",
responses(
(status = 200, description = "Logs a watchtime request.")),
tag="watchtime"
)]
pub async fn log_watchtime(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Json(podcast_watch): Json<PodcastWatchedPostModel>,
) -> Result<StatusCode, CustomError> {
    let podcast_episode_id = podcast_watch.podcast_episode_id.clone();
    watchtime::log_watchtime(
        state.watchtime_service.as_ref(),
        requester.username.clone(),
        podcast_watch,
    )
    .map_err(map_watchtime_error)?;
    tracing::debug!("Logged watchtime for episode: {podcast_episode_id}");
    Ok(StatusCode::OK)
}

#[utoipa::path(
get,
path="/podcasts/episode/lastwatched",
params(LastWatchedQuery),
responses(
(status = 200, description = "Gets the last watched podcast episodes, newest first, page by page.", body= Vec<LastWatchedItem>)),
tag="watchtime"
)]
pub async fn get_last_watched(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    Query(query): Query<LastWatchedQuery>,
    headers: HeaderMap,
) -> Result<Json<Vec<LastWatchedItem>>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let episodes = watchtime::get_last_watched(
        state.watchtime_service.as_ref(),
        &requester,
        query.into(),
        api_key.as_deref(),
        &server_url,
    )
    .map_err(map_watchtime_error)?
    .into_iter()
    .collect();
    Ok(Json(episodes))
}

#[utoipa::path(
get,
path="/podcasts/episode/{id}",
responses(
(status = 200, description = "Gets watchtime by id.", body=EpisodeDto)),
tag="watchtime"
)]
pub async fn get_watchtime(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<EpisodeDto>, CustomError> {
    watchtime::get_watchtime(state.watchtime_service.as_ref(), &id, &requester.username)
        .map(Json)
        .map_err(map_watchtime_error)
}

#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, utoipa::ToSchema)]
pub struct EpisodePlayedRequest {
    pub played: bool,
}

#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, utoipa::ToSchema)]
pub struct EpisodePlayedResponse {
    /// Whether the episode's state changed (false when it already was so).
    pub changed: bool,
}

#[utoipa::path(
put,
path="/podcasts/episode/{id}/played",
request_body = EpisodePlayedRequest,
responses(
(status = 200, description = "Marks the episode as played or unplayed for the current user, without counting listening time.", body = EpisodePlayedResponse),
(status = 404, description = "No episode with this id.")),
tag="watchtime"
)]
pub async fn set_episode_played(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    Json(request): Json<EpisodePlayedRequest>,
) -> Result<Json<EpisodePlayedResponse>, CustomError> {
    let username = requester.username.clone();
    let changed = tokio::task::spawn_blocking(move || {
        state
            .watchtime_service
            .set_episode_played(&id, &username, request.played)
    })
    .await
    .map_err(|_| CustomError::from(CustomErrorInner::Unknown(Debug)))??;
    Ok(Json(EpisodePlayedResponse { changed }))
}

fn map_watchtime_error(error: WatchtimeControllerError<CustomError>) -> CustomError {
    match error {
        WatchtimeControllerError::NotFound => CustomErrorInner::NotFound(Debug).into(),
        WatchtimeControllerError::Service(error) => error,
    }
}

pub fn get_watchtime_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(log_watchtime))
        .routes(routes!(get_last_watched))
        .routes(routes!(get_watchtime))
        .routes(routes!(set_episode_played))
}

#[cfg(test)]
mod tests {
    use crate::episodes::PodcastEpisodeEntity as PodcastEpisode;
    use crate::history::{EpisodeAction, EpisodeDto};
    use crate::test_support::tests::handle_test_startup;
    use crate::test_support::tests::test_connection as get_connection;
    use podfetch_persistence::schema::podcast_episodes::dsl as pe_dsl;
    use serde_json::json;
    use uuid::Uuid;

    fn insert_episode(
        podcast_id: &str,
        episode_id: &str,
        guid: &str,
        title: &str,
    ) -> PodcastEpisode {
        use diesel::ExpressionMethods;
        use diesel::RunQueryDsl;

        diesel::insert_into(pe_dsl::podcast_episodes)
            .values((
                pe_dsl::id.eq(Uuid::new_v4().to_string()),
                pe_dsl::podcast_id.eq(podcast_id.to_string()),
                pe_dsl::episode_id.eq(episode_id.to_string()),
                pe_dsl::name.eq(title.to_string()),
                pe_dsl::url.eq(format!("https://example.com/{episode_id}.mp3")),
                pe_dsl::date_of_recording.eq("2026-03-01T00:00:00Z".to_string()),
                pe_dsl::image_url.eq("http://localhost:8080/ui/default.jpg".to_string()),
                pe_dsl::total_time.eq(1800),
                pe_dsl::description.eq("watchtime test".to_string()),
                pe_dsl::guid.eq(guid.to_string()),
                pe_dsl::episode_numbering_processed.eq(false),
            ))
            .execute(&mut get_connection())
            .unwrap();
        crate::test_support::tests::episode_by_feed_id(episode_id)
    }

    fn admin_user_id() -> Uuid {
        let username = crate::test_support::tests::ENVIRONMENT_SERVICE
            .username
            .clone()
            .unwrap_or_else(|| "postgres".to_string());
        crate::test_support::tests::app_state()
            .user_auth_service
            .find_by_username(&username)
            .unwrap()
            .id
    }

    fn assert_client_error_status(status: u16) {
        assert!(
            (400..500).contains(&status),
            "expected 4xx status, got {status}"
        );
    }

    #[tokio::test]
    async fn test_log_watchtime_and_fetch_by_episode_id() {
        let server = handle_test_startup().await;

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Watchtime Podcast",
                "watchtime-podcast",
                "https://example.com/watchtime.xml",
                "http://localhost:8080/ui/default.jpg",
                "watchtime-podcast",
            )
            .unwrap();
        let podcast_episode = insert_episode(
            &podcast.id.clone(),
            "watchtime-episode-1",
            "watchtime-guid-1",
            "Watchtime Episode 1",
        );

        let log_response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": podcast_episode.episode_id,
                "time": 133
            }))
            .await;
        assert_eq!(log_response.status_code(), 200);

        let get_response = server
            .test_server
            .get("/api/v1/podcasts/episode/watchtime-episode-1")
            .await;
        assert_eq!(get_response.status_code(), 200);
        let episode = get_response.json::<EpisodeDto>();
        assert_eq!(episode.position, Some(133));
        assert_eq!(episode.started, Some(133));
        assert_eq!(episode.action, EpisodeAction::Play);

        let last_watched = server
            .test_server
            .get("/api/v1/podcasts/episode/lastwatched")
            .await;
        assert_eq!(last_watched.status_code(), 200);
        let payload = last_watched.json::<serde_json::Value>();
        assert_eq!(payload.as_array().unwrap().len(), 1);
        assert_eq!(
            payload[0]["podcastEpisode"]["episode_id"],
            json!("watchtime-episode-1")
        );
    }

    #[tokio::test]
    async fn test_log_watchtime_for_unknown_episode_returns_not_found() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": "does-not-exist",
                "time": 10
            }))
            .await;

        assert_eq!(response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_get_watchtime_for_unknown_episode_returns_not_found() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .get("/api/v1/podcasts/episode/never-seen-episode")
            .await;

        assert_eq!(response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_log_watchtime_rejects_invalid_payload() {
        let server = handle_test_startup().await;

        let missing_time_response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": "watchtime-invalid"
            }))
            .await;
        assert_client_error_status(missing_time_response.status_code().as_u16());

        let wrong_type_response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": "watchtime-invalid",
                "time": "not-a-number"
            }))
            .await;
        assert_client_error_status(wrong_type_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_get_last_watched_rewrites_urls_with_forwarded_headers() {
        let mut server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("watchtime-rewrite-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Watchtime Rewrite Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "",
                &podcast_slug,
            )
            .unwrap();
        let podcast_episode = insert_episode(
            &podcast.id.clone(),
            &format!("watchtime-rewrite-episode-{unique}"),
            &format!("watchtime-rewrite-guid-{unique}"),
            "Watchtime Rewrite Episode",
        );

        let log_response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": podcast_episode.episode_id,
                "time": 77
            }))
            .await;
        assert_eq!(log_response.status_code(), 200);

        server
            .test_server
            .add_header("x-forwarded-host", "podfetch.example.com");
        server.test_server.add_header("x-forwarded-proto", "https");
        server
            .test_server
            .add_header("x-forwarded-prefix", "/mobile");

        let response = server
            .test_server
            .get("/api/v1/podcasts/episode/lastwatched")
            .await;
        assert_eq!(response.status_code(), 200);

        let payload = response.json::<serde_json::Value>();
        let first_item = &payload.as_array().unwrap()[0];
        assert!(
            first_item["podcastEpisode"]["local_url"]
                .as_str()
                .unwrap()
                .starts_with("https://podfetch.example.com/mobile/")
        );
        assert!(
            first_item["podcast"]["image_url"]
                .as_str()
                .unwrap()
                .starts_with("https://podfetch.example.com/mobile/")
        );
    }

    #[tokio::test]
    async fn test_get_last_watched_returns_empty_without_watch_history() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .get("/api/v1/podcasts/episode/lastwatched")
            .await;
        assert_eq!(response.status_code(), 200);

        let payload = response.json::<serde_json::Value>();
        assert!(payload.as_array().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_log_watchtime_twice_updates_existing_position() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("watchtime-update-podcast-{unique}");
        let episode_id = format!("watchtime-update-episode-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Watchtime Update Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let podcast_episode = insert_episode(
            &podcast.id.clone(),
            &episode_id,
            &format!("watchtime-update-guid-{unique}"),
            "Watchtime Update Episode",
        );

        let first_log = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": podcast_episode.episode_id,
                "time": 40
            }))
            .await;
        assert_eq!(first_log.status_code(), 200);

        let second_log = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": episode_id,
                "time": 95
            }))
            .await;
        assert_eq!(second_log.status_code(), 200);

        let get_response = server
            .test_server
            .get(&format!("/api/v1/podcasts/episode/{episode_id}"))
            .await;
        assert_eq!(get_response.status_code(), 200);
        let episode = get_response.json::<EpisodeDto>();
        assert_eq!(episode.position, Some(95));
        assert_eq!(episode.started, Some(95));
    }

    #[tokio::test]
    async fn test_log_watchtime_with_lower_time_keeps_endpoint_successful() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("watchtime-seekback-podcast-{unique}");
        let episode_id = format!("watchtime-seekback-episode-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Watchtime Seekback Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let podcast_episode = insert_episode(
            &podcast.id.clone(),
            &episode_id,
            &format!("watchtime-seekback-guid-{unique}"),
            "Watchtime Seekback Episode",
        );

        let first_log = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": podcast_episode.episode_id,
                "time": 120
            }))
            .await;
        assert_eq!(first_log.status_code(), 200);

        let second_log = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": episode_id,
                "time": 60
            }))
            .await;
        assert_eq!(second_log.status_code(), 200);

        let get_response = server
            .test_server
            .get(&format!("/api/v1/podcasts/episode/{episode_id}"))
            .await;
        assert_eq!(get_response.status_code(), 200);
        let episode = get_response.json::<EpisodeDto>();
        assert_eq!(episode.position, Some(60));
        assert_eq!(episode.started, Some(60));
    }

    #[tokio::test]
    async fn test_get_last_watched_rewrites_urls_with_host_fallback_only() {
        let mut server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("watchtime-host-fallback-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Watchtime Host Fallback Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let podcast_episode = insert_episode(
            &podcast.id.clone(),
            &format!("watchtime-host-fallback-episode-{unique}"),
            &format!("watchtime-host-fallback-guid-{unique}"),
            "Watchtime Host Fallback Episode",
        );

        let log_response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({
                "podcastEpisodeId": podcast_episode.episode_id,
                "time": 33
            }))
            .await;
        assert_eq!(log_response.status_code(), 200);

        server
            .test_server
            .add_header("x-forwarded-host", "podfetch-host-only.example.com");

        let response = server
            .test_server
            .get("/api/v1/podcasts/episode/lastwatched")
            .await;
        assert_eq!(response.status_code(), 200);

        let payload = response.json::<serde_json::Value>();
        let first_item = &payload.as_array().unwrap()[0];
        assert!(
            first_item["podcastEpisode"]["local_url"]
                .as_str()
                .unwrap()
                .contains("://podfetch-host-only.example.com/")
        );
    }

    #[tokio::test]
    async fn test_watchtime_endpoints_return_client_error_for_wrong_http_methods() {
        let server = handle_test_startup().await;

        let get_on_log_endpoint = server.test_server.get("/api/v1/podcasts/episode").await;
        assert_client_error_status(get_on_log_endpoint.status_code().as_u16());

        let put_on_log_endpoint = server.test_server.put("/api/v1/podcasts/episode").await;
        assert_client_error_status(put_on_log_endpoint.status_code().as_u16());

        let post_on_get_by_id = server
            .test_server
            .post("/api/v1/podcasts/episode/some-id")
            .await;
        assert_client_error_status(post_on_get_by_id.status_code().as_u16());

        let post_on_last_watched = server
            .test_server
            .post("/api/v1/podcasts/episode/lastwatched")
            .await;
        assert_client_error_status(post_on_last_watched.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_watchtime_endpoints_return_not_found_for_invalid_paths() {
        let server = handle_test_startup().await;

        let wrong_prefix = server.test_server.get("/api/v1/podcastz/episode").await;
        assert_eq!(wrong_prefix.status_code(), 404);

        let wrong_pluralization = server.test_server.get("/api/v1/podcats/episodes").await;
        assert_eq!(wrong_pluralization.status_code(), 404);

        let extra_segment = server
            .test_server
            .get("/api/v1/podcasts/episode/lastwatched/extra")
            .await;
        assert_eq!(extra_segment.status_code(), 404);
    }

    #[tokio::test]
    async fn test_log_watchtime_rejects_non_object_payloads() {
        let server = handle_test_startup().await;

        let null_payload_response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!(null))
            .await;
        assert_client_error_status(null_payload_response.status_code().as_u16());

        let array_payload_response = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!(["episode", 10]))
            .await;
        assert_client_error_status(array_payload_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_get_watchtime_with_invalid_path_fragment_returns_client_error() {
        let server = handle_test_startup().await;

        let response = server.test_server.get("/api/v1/podcasts/episode/%").await;
        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_mark_single_episode_played_and_unplayed_again() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("watchtime-played-podcast-{unique}");
        let episode_id = format!("watchtime-played-episode-{unique}");
        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Watchtime Played Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let other_episode_id = format!("watchtime-played-other-{unique}");
        insert_episode(
            &podcast.id,
            &episode_id,
            &format!("watchtime-played-guid-{unique}"),
            "Played Episode",
        );
        insert_episode(
            &podcast.id,
            &other_episode_id,
            &format!("watchtime-played-other-guid-{unique}"),
            "Other Episode",
        );
        let watchtime = |server: &crate::test_support::tests::TestServerWrapper, id: String| {
            server
                .test_server
                .get(&format!("/api/v1/podcasts/episode/{id}"))
        };
        let mark = |server: &crate::test_support::tests::TestServerWrapper, played: bool| {
            server
                .test_server
                .put(&format!("/api/v1/podcasts/episode/{episode_id}/played"))
                .json(&json!({ "played": played }))
        };

        let response = mark(&server, true).await;
        assert_eq!(response.status_code(), 200);
        assert_eq!(response.json::<serde_json::Value>()["changed"], json!(true));
        let episode = watchtime(&server, episode_id.clone())
            .await
            .json::<EpisodeDto>();
        assert_eq!(episode.position, Some(1800));
        assert_eq!(episode.total, Some(1800));

        // Marking again changes nothing.
        let response = mark(&server, true).await;
        assert_eq!(
            response.json::<serde_json::Value>()["changed"],
            json!(false)
        );

        let response = mark(&server, false).await;
        assert_eq!(response.json::<serde_json::Value>()["changed"], json!(true));
        let episode = watchtime(&server, episode_id.clone())
            .await
            .json::<EpisodeDto>();
        assert_eq!(episode.position, Some(0));

        // Only this episode was touched, and nothing counts as listening time.
        assert_eq!(
            watchtime(&server, other_episode_id).await.status_code(),
            404
        );
        let events = crate::test_support::tests::app_state()
            .listening_events
            .get_by_user_and_range(admin_user_id(), None, None)
            .unwrap();
        assert!(events.is_empty());
    }

    #[tokio::test]
    async fn test_unmark_an_episode_after_marking_the_whole_podcast_played() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("watchtime-bulk-podcast-{unique}");
        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Watchtime Bulk Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        for i in 0..3 {
            insert_episode(
                &podcast.id,
                &format!("watchtime-bulk-{unique}-{i}"),
                &format!("watchtime-bulk-guid-{unique}-{i}"),
                &format!("Bulk {i}"),
            );
        }
        let unlistened = |server: &crate::test_support::tests::TestServerWrapper| {
            server.test_server.get(&format!(
                "/api/v1/podcasts/{}/episodes?only_unlistened=true",
                podcast.id
            ))
        };
        server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/episodes/played", podcast.id))
            .json(&json!({ "played": true }))
            .await;
        assert!(
            unlistened(&server)
                .await
                .json::<serde_json::Value>()
                .as_array()
                .unwrap()
                .is_empty()
        );

        let response = server
            .test_server
            .put(&format!(
                "/api/v1/podcasts/episode/watchtime-bulk-{unique}-1/played"
            ))
            .json(&json!({ "played": false }))
            .await;
        assert_eq!(response.status_code(), 200);

        let payload = unlistened(&server).await.json::<serde_json::Value>();
        let still_unlistened = payload.as_array().unwrap();
        assert_eq!(still_unlistened.len(), 1);
        assert_eq!(
            still_unlistened[0]["podcastEpisode"]["episode_id"],
            json!(format!("watchtime-bulk-{unique}-1"))
        );
    }

    #[tokio::test]
    async fn test_mark_unknown_episode_played_returns_not_found() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .put("/api/v1/podcasts/episode/never-seen-episode/played")
            .json(&json!({ "played": true }))
            .await;

        assert_eq!(response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_mark_episode_played_requires_the_flag() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .put("/api/v1/podcasts/episode/some-episode/played")
            .json(&json!({}))
            .await;

        assert_client_error_status(response.status_code().as_u16());
    }
}
