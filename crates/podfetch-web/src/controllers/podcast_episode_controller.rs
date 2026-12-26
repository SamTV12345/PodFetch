use crate::app_state::AppState;
use crate::auth_middleware::FeedApiKey;
use crate::controllers::id_resolver::{ResolvedId, parse_resolved_id};
use crate::history::EpisodeDto;
use crate::history::map_episode_to_dto;
pub use crate::podcast_episode::{
    EpisodeFormatDto, FavoritePut, OptionalId, PodcastChapterDto, TimelineQueryParams,
};
use crate::podcast_episode::{
    PodcastEpisodeControllerError, PodcastEpisodeWithHistory as WebPodcastEpisodeWithHistory,
    TimeLinePodcastEpisode, TimeLinePodcastItem,
};
use crate::podcast_episode::{
    get_episode_with_history as web_get_episode_with_history,
    get_podcast_episodes_with_history as web_get_podcast_episodes_with_history,
    require_privileged as web_require_privileged,
};
use crate::podcast_episode_dto::PodcastEpisodeDto;
use crate::url_rewriting::resolve_server_url_from_headers;
use crate::usecases::timeline::TimelineItem;
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::http::StatusCode;
use axum::{Extension, Json};
use common_infrastructure::error::ErrorSeverity::Warning;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use podfetch_gpodder::dto::subscription::GPodderAvailablePodcast;
use podfetch_identity::api::Principal;
use podfetch_media::naming::{EpisodeNaming, NamingRules, Replacement};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

pub type PodcastEpisodeWithHistory = WebPodcastEpisodeWithHistory<PodcastEpisodeDto, EpisodeDto>;

fn map_podcast_episode_controller_error(
    error: PodcastEpisodeControllerError<CustomError>,
) -> CustomError {
    match error {
        PodcastEpisodeControllerError::Forbidden => CustomErrorInner::Forbidden(Warning).into(),
        PodcastEpisodeControllerError::NotFound => CustomErrorInner::NotFound(Warning).into(),
        PodcastEpisodeControllerError::BadRequest(message) => {
            CustomErrorInner::BadRequest(message, Warning).into()
        }
        PodcastEpisodeControllerError::Service(error) => error,
    }
}

#[utoipa::path(
    get,
    path="/podcasts/episodes/{id}/chapters",
    responses(
(status = 200, description = "Finds all chapters of the podcast episode.", body =
[PodcastChapterDto])),
    tag = "podcast_episodes"
)]
pub async fn find_all_chapters_of_podcast_episode(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Vec<PodcastChapterDto>>, CustomError> {
    // no auth needed for this endpoint
    let episode_id = resolve_episode_uuid(&state.episodes, &id)?;

    let chapters_of_podcast: Vec<PodcastChapterDto> = state
        .podcast_episode_chapter_service
        .get_chapters_by_episode_id(episode_id)?
        .into_iter()
        .map(|v| PodcastChapterDto {
            id: v.id,
            title: v.title,
            start_time: v.start_time,
            end_time: v.end_time,
        })
        .collect();

    Ok(Json(chapters_of_podcast))
}

#[utoipa::path(
    get,
    path="/episodes/{id}",
    params(OptionalId),
    responses(
(status = 200, description = "Finds all podcast episodes of a given podcast id.", body =
[PodcastEpisodeWithHistory])),
    tag = "podcast_episodes"
)]
pub async fn get_podcast_episode_by_id(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
) -> Result<Json<PodcastEpisodeWithHistory>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let requester_username = requester.username.clone();
    let episode_with_history = web_get_episode_with_history(
        &id,
        &requester_username,
        |episode_id| {
            state
                .episodes
                .get_podcast_episode_by_id(episode_id)
                .map(|opt| {
                    opt.map(|podcast_inner| {
                        PodcastEpisodeDto::from_episode_with_user(
                            &state.urls,
                            podcast_inner,
                            api_key.as_deref(),
                            None,
                            &server_url,
                        )
                    })
                })
        },
        |episode_id, username| {
            state
                .watchtime_service
                .get_watchtime(episode_id, username)
                .map(|episode| episode.as_ref().map(map_episode_to_dto))
        },
    )
    .map_err(map_podcast_episode_controller_error)?;

    Ok(Json(episode_with_history))
}

#[utoipa::path(
get,
path="/podcasts/{id}/episodes",
params(OptionalId),
responses(
(status = 200, description = "Finds all podcast episodes of a given podcast id.", body =
[PodcastEpisodeWithHistory])),
tag = "podcast_episodes"
)]
pub async fn find_all_podcast_episodes_of_podcast(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(user): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    last_podcast_episode: Query<OptionalId>,
    headers: HeaderMap,
) -> Result<Json<Vec<PodcastEpisodeWithHistory>>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let podcast_uuid = resolve_podcast_uuid(&state.podcasts, &id)?;
    let mapped_podcasts = web_get_podcast_episodes_with_history(
        podcast_uuid,
        &user.username,
        last_podcast_episode.last_podcast_episode.clone(),
        last_podcast_episode.only_unlistened,
        |podcast_id, last_episode, only_unlistened, _username| {
            state
                .episodes
                .get_podcast_episodes_of_podcast(
                    podcast_id,
                    last_episode,
                    only_unlistened,
                    last_podcast_episode.only_downloaded,
                    &user,
                )
                .map(|episodes| {
                    episodes
                        .into_iter()
                        .map(|podcast_inner| {
                            let mapped_podcast_episode = PodcastEpisodeDto::from_episode_with_user(
                                &state.urls,
                                podcast_inner.0,
                                api_key.as_deref(),
                                podcast_inner.2,
                                &server_url,
                            );
                            (
                                mapped_podcast_episode,
                                podcast_inner.1.as_ref().map(map_episode_to_dto),
                            )
                        })
                        .collect()
                })
        },
    )
    .map_err(map_podcast_episode_controller_error)?;
    Ok(Json(mapped_podcasts))
}

#[utoipa::path(
    get,
    path="/podcasts/available/gpodder",
    responses(
(status = 200, description = "Finds all podcast not in webview", body =
[GPodderAvailablePodcast])),
    tag = "gpodder"
)]
pub async fn get_available_podcasts_not_in_webview(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<Vec<GPodderAvailablePodcast>>, CustomError> {
    web_require_privileged::<CustomError>(requester.is_privileged_user())
        .map_err(map_podcast_episode_controller_error)?;
    // API composition: subscribed feeds from gPodder sync, minus the ones
    // the catalog already has.
    let mut not_in_catalog = Vec::new();
    for feed in state.subscription_service.get_subscribed_feeds()? {
        if state.podcasts.find_by_rss_feed(&feed.podcast)?.is_none() {
            not_in_catalog.push(feed);
        }
    }

    Ok(Json(not_in_catalog))
}

#[utoipa::path(
get,
path="/podcasts/timeline",
params(TimelineQueryParams),
responses(
(status = 200, description = "Gets the current timeline of the user", body = TimeLinePodcastItem)),
tag = "podcasts"
)]
pub async fn get_timeline(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    Query(favored_only): Query<TimelineQueryParams>,
    headers: HeaderMap,
) -> Result<Json<TimeLinePodcastItem>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let res = TimelineItem::get_timeline(
        &state,
        requester,
        api_key.as_deref(),
        favored_only,
        &server_url,
    )?;

    let mapped_timeline = res
        .data
        .iter()
        .map(|podcast_episode| {
            let (mapped_podcast_episode, mapped_podcast, history, favorite) =
                podcast_episode.clone();
            TimeLinePodcastEpisode {
                podcast_episode: mapped_podcast_episode,
                podcast: mapped_podcast,
                history,
                favorite,
            }
        })
        .collect::<Vec<TimeLinePodcastEpisode>>();
    Ok(Json(TimeLinePodcastItem {
        data: mapped_timeline,
        total_elements: res.total_elements,
    }))
}

/**
 * id is the episode id (uuid)
 */
#[utoipa::path(
put,
path="/podcasts/{id}/episodes/favor",
    responses(
(status = 200, description = "Likes a given podcast episode.", body=FavoritePut)),
    tag = "podcast_episodes"
)]
pub async fn like_podcast_episode(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    Json(fav): Json<FavoritePut>,
) -> Result<StatusCode, CustomError> {
    let episode_id = resolve_episode_uuid(&state.episodes, &id)?;
    println!("User id is {}, Episode id is {}", requester.id, episode_id);
    state.favorite_podcast_episode_service.set_favorite(
        requester.id.into(),
        episode_id,
        fav.favored,
    )?;

    Ok(StatusCode::OK)
}

/**
 * id is the episode id (uuid)
 */
#[utoipa::path(
put,
path="/podcasts/{id}/episodes/download",
responses(
(status = 200, description = "Starts the download of a given podcast episode")),
tag = "podcast_episodes"
)]
pub async fn download_podcast_episodes_of_podcast(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<StatusCode, CustomError> {
    web_require_privileged::<CustomError>(requester.is_privileged_user())
        .map_err(map_podcast_episode_controller_error)?;

    spawn_single_episode_download(
        state.media.library.clone(),
        state.episodes.clone(),
        state.podcasts.clone(),
        id,
    );

    Ok(StatusCode::OK)
}

/// Download a single episode (identified by its RSS `episode_id`) on a blocking
/// worker, then mark it available and broadcast the change. Shared by the
/// per-episode download endpoint and the inbox "queue for download" action.
pub(crate) fn spawn_single_episode_download(
    library: std::sync::Arc<podfetch_media::library::MediaLibrary>,
    episodes: std::sync::Arc<crate::episodes::Episodes>,
    podcasts: std::sync::Arc<crate::services::podcast::service::PodcastService>,
    episode_id: String,
) {
    tokio::task::spawn_blocking(move || {
        let found = episodes
            .get_podcast_episode_by_id(&episode_id)
            .and_then(|episode| {
                let episode = episode
                    .ok_or_else(|| -> CustomError { CustomErrorInner::NotFound(Warning).into() })?;
                let podcast =
                    podcasts.get_podcast(resolve_podcast_uuid(&podcasts, &episode.podcast_id)?)?;
                Ok((episode, podcast))
            });
        let result = found.and_then(|(episode, podcast)| {
            library.download_on_request(
                &crate::media::media_episode(&episode),
                &crate::media::media_podcast(&podcast),
            )
        });
        if let Err(err) = result {
            tracing::error!("Error downloading episode {episode_id}: {err}");
        }
    });
}

/**
 * id is the episode id (uuid)
 */
#[utoipa::path(
delete,
path="/episodes/{id}/download",
responses(
(status = 204, description = "Removes the download of a given podcast episode. This very episode \
won't be included in further checks/downloads unless done by user.")),
tag = "podcast_episodes"
)]
pub async fn delete_podcast_episode_locally(
    State(state): State<AppState>,
    id: Path<String>,
    requester: Extension<Principal>,
) -> Result<StatusCode, CustomError> {
    web_require_privileged::<CustomError>(requester.is_privileged_user())
        .map_err(map_podcast_episode_controller_error)?;

    let library = state.media.library.clone();
    tokio::task::spawn_blocking(move || {
        let episode = state
            .episodes
            .get_podcast_episode_by_id(&id)?
            .ok_or_else(|| -> CustomError { CustomErrorInner::NotFound(Warning).into() })?;
        library.delete_on_request(&crate::media::media_episode(&episode))
    })
    .await
    .map_err(join_error)??;

    Ok(StatusCode::NO_CONTENT)
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub struct BatchActionResponse {
    pub affected: usize,
}

/// Resolve a podcast `{id}` path segment (UUID or legacy integer) to the
/// canonical podcast `Uuid`.
pub(crate) fn resolve_podcast_uuid(
    podcasts: &crate::services::podcast::service::PodcastService,
    id: &str,
) -> Result<uuid::Uuid, CustomError> {
    match parse_resolved_id(id)? {
        ResolvedId::Uuid(uuid) => Ok(uuid),
        ResolvedId::Legacy(legacy) => {
            let podcast = podcasts.get_podcast_by_legacy_id(legacy)?;
            uuid::Uuid::parse_str(&podcast.id)
                .map_err(|_| CustomErrorInner::NotFound(Warning).into())
        }
    }
}

/// Resolve an episode `{id}` path segment (UUID or legacy integer) to the
/// canonical episode `Uuid`.
pub(crate) fn resolve_episode_uuid(
    episodes: &crate::episodes::Episodes,
    id: &str,
) -> Result<uuid::Uuid, CustomError> {
    match parse_resolved_id(id)? {
        ResolvedId::Uuid(uuid) => Ok(uuid),
        ResolvedId::Legacy(legacy) => {
            let episode = episodes
                .get_podcast_episode_by_legacy_id(legacy)?
                .ok_or_else(|| CustomError::from(CustomErrorInner::NotFound(Warning)))?;
            uuid::Uuid::parse_str(&episode.id)
                .map_err(|_| CustomErrorInner::NotFound(Warning).into())
        }
    }
}

#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, utoipa::ToSchema)]
pub struct PodcastEpisodesPlayedRequest {
    pub played: bool,
}

#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, utoipa::ToSchema)]
pub struct PodcastEpisodesPlayedResponse {
    /// Number of episodes whose state changed.
    pub changed: usize,
}

#[utoipa::path(
put,
path="/podcasts/{id}/episodes/played",
request_body = PodcastEpisodesPlayedRequest,
responses(
(status = 200, description = "Marks all episodes of the podcast as played or unplayed for the current user.", body = PodcastEpisodesPlayedResponse)),
tag = "podcast_episodes"
)]
pub async fn set_all_podcast_episodes_played(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
    Json(request): Json<PodcastEpisodesPlayedRequest>,
) -> Result<Json<PodcastEpisodesPlayedResponse>, CustomError> {
    let podcast_id = resolve_podcast_uuid(&state.podcasts, &id)?;
    let username = requester.username.clone();
    let changed = tokio::task::spawn_blocking(move || {
        state
            .watchtime_service
            .set_podcast_episodes_played(podcast_id, &username, request.played)
    })
    .await
    .map_err(|_| CustomError::from(CustomErrorInner::Unknown(Warning)))??;
    Ok(Json(PodcastEpisodesPlayedResponse { changed }))
}

#[utoipa::path(
post,
path="/podcasts/{id}/episodes/download-all",
responses(
(status = 202, description = "Queues every missing episode of the podcast for download.")),
tag = "podcast_episodes"
)]
pub async fn download_all_missing_episodes(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<StatusCode, CustomError> {
    web_require_privileged::<CustomError>(requester.is_admin())
        .map_err(map_podcast_episode_controller_error)?;
    let podcast_id = resolve_podcast_uuid(&state.podcasts, &id)?;

    let library = state.media.library.clone();
    tokio::task::spawn_blocking(move || {
        if let Err(err) = library.download_missing(&podcast_id.to_string()) {
            tracing::error!("download-all failed for podcast {podcast_id}: {err}");
        }
    });

    Ok(StatusCode::ACCEPTED)
}

/// Inclusive chronological episode-position range (oldest episode = 1).
#[derive(serde::Deserialize, utoipa::ToSchema)]
pub struct DownloadRange {
    pub from: u32,
    pub to: u32,
}

#[utoipa::path(
post,
path="/podcasts/{id}/episodes/download-range",
request_body=DownloadRange,
responses(
(status = 202, description = "Queues the missing episodes in the given position range for download.")),
tag = "podcast_episodes"
)]
pub async fn download_episode_range(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
    Json(range): Json<DownloadRange>,
) -> Result<StatusCode, CustomError> {
    web_require_privileged::<CustomError>(requester.is_admin())
        .map_err(map_podcast_episode_controller_error)?;
    let podcast_id = resolve_podcast_uuid(&state.podcasts, &id)?;

    let library = state.media.library.clone();
    tokio::task::spawn_blocking(move || {
        if let Err(err) = library.download_range(
            &podcast_id.to_string(),
            range.from as usize,
            range.to as usize,
        ) {
            tracing::error!("download-range failed for podcast {podcast_id}: {err}");
        }
    });

    Ok(StatusCode::ACCEPTED)
}

#[utoipa::path(
post,
path="/podcasts/{id}/episodes/resync-files",
responses(
(status = 202, description = "Re-downloads episodes whose file is missing on disk.")),
tag = "podcast_episodes"
)]
pub async fn resync_files_for_podcast(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<StatusCode, CustomError> {
    web_require_privileged::<CustomError>(requester.is_admin())
        .map_err(map_podcast_episode_controller_error)?;
    let podcast_id = resolve_podcast_uuid(&state.podcasts, &id)?;

    let library = state.media.library.clone();
    tokio::task::spawn_blocking(move || {
        if let Err(err) = library.download_lost(&podcast_id.to_string()) {
            tracing::error!("resync-files failed for podcast {podcast_id}: {err}");
        }
    });

    Ok(StatusCode::ACCEPTED)
}

#[utoipa::path(
post,
path="/podcasts/{id}/episodes/resync-db",
responses(
(status = 200, description = "Clears DB download flags for episodes whose file is missing on disk.", body = BatchActionResponse)),
tag = "podcast_episodes"
)]
pub async fn resync_db_for_podcast(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<Json<BatchActionResponse>, CustomError> {
    web_require_privileged::<CustomError>(requester.is_admin())
        .map_err(map_podcast_episode_controller_error)?;
    let podcast_id = resolve_podcast_uuid(&state.podcasts, &id)?;

    let library = state.media.library.clone();
    let affected = tokio::task::spawn_blocking(move || library.resync(&podcast_id.to_string()))
        .await
        .map_err(join_error)??;

    Ok(Json(BatchActionResponse { affected }))
}

#[utoipa::path(
delete,
path="/podcasts/{id}/episodes/downloads",
responses(
(status = 200, description = "Removes every downloaded file for this podcast and clears the matching DB flags.", body = BatchActionResponse)),
tag = "podcast_episodes"
)]
pub async fn delete_all_downloaded_files(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<Json<BatchActionResponse>, CustomError> {
    web_require_privileged::<CustomError>(requester.is_admin())
        .map_err(map_podcast_episode_controller_error)?;
    let podcast_id = resolve_podcast_uuid(&state.podcasts, &id)?;

    let library = state.media.library.clone();
    let episodes = state.episodes.clone();
    let affected = tokio::task::spawn_blocking(move || {
        // Favorites keep their files, as with the automatic cleanup.
        let keep = episodes.liked_episodes_of_podcast(podcast_id)?;
        library.remove_files(&podcast_id.to_string(), &keep)
    })
    .await
    .map_err(join_error)??;

    Ok(Json(BatchActionResponse { affected }))
}

#[utoipa::path(
    post,
    path="/episodes/formatting",
    responses(
(status = 204, description = "Retrieve episode sample format")),
    tag = "podcast_episodes"
)]
pub async fn retrieve_episode_sample_format(
    sample_string: Json<EpisodeFormatDto>,
) -> Result<Json<String>, CustomError> {
    // Sample episode for formatting
    let episode = EpisodeNaming {
        name: "My Homelab".to_string(),
        url: "http://podigee.com/rss/123".to_string(),
        date_of_recording: "2023-12-24".to_string(),
        total_time: 1200,
        description: "My description".to_string(),
        guid: "081923123".to_string(),
    };
    let rules = NamingRules {
        replacement: Replacement::Remove,
        episode_format: sample_string.0.content,
        podcast_format: "test".to_string(),
    };
    let result = podfetch_media::naming::episode_file_stem(&rules, &episode, 1, None)?;

    Ok(Json(result))
}

pub fn get_podcast_episode_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(find_all_podcast_episodes_of_podcast))
        .routes(routes!(get_available_podcasts_not_in_webview))
        .routes(routes!(get_timeline))
        .routes(routes!(like_podcast_episode))
        .routes(routes!(get_podcast_episode_by_id))
        .routes(routes!(download_podcast_episodes_of_podcast))
        .routes(routes!(delete_podcast_episode_locally))
        .routes(routes!(download_all_missing_episodes))
        .routes(routes!(set_all_podcast_episodes_played))
        .routes(routes!(download_episode_range))
        .routes(routes!(resync_files_for_podcast))
        .routes(routes!(resync_db_for_podcast))
        .routes(routes!(delete_all_downloaded_files))
        .routes(routes!(retrieve_episode_sample_format))
        .routes(routes!(find_all_chapters_of_podcast_episode))
}

fn join_error(err: tokio::task::JoinError) -> CustomError {
    tracing::error!("Blocking task failed: {err}");
    CustomErrorInner::Unknown(common_infrastructure::error::ErrorSeverity::Error).into()
}

#[cfg(test)]
mod tests {
    use crate::app_state::AppState;
    use podfetch_catalog::domain::podcast::PodcastRepository;
    use podfetch_catalog::persistence::podcast::DieselPodcastRepository;

    use crate::episodes::PodcastEpisodeEntity as PodcastEpisode;
    use crate::test_support::tests::ENVIRONMENT_SERVICE;
    use crate::test_support::tests::handle_test_startup;
    use crate::test_support::tests::test_connection as get_connection;
    use crate::test_utils::test_builder::user_test_builder::tests::UserTestDataBuilder;
    use axum::Extension;
    use axum::extract::{Path, State};
    use chrono::Utc;
    use common_infrastructure::error::CustomErrorInner;
    use diesel::ExpressionMethods;
    use diesel::QueryDsl;
    use diesel::RunQueryDsl;
    use podfetch_identity::api::Principal;
    use podfetch_identity::domain::user::User;
    use podfetch_persistence::schema::podcast_episodes::dsl as pe_dsl;
    use podfetch_persistence::schema::subscriptions::dsl as subs_dsl;
    use serde_json::json;
    use uuid::Uuid;

    fn unique_name(prefix: &str) -> String {
        format!("{prefix}-{}", Uuid::new_v4())
    }

    fn non_admin_user() -> User {
        UserTestDataBuilder::new().build()
    }

    fn app_state() -> AppState {
        crate::test_support::tests::app_state()
    }

    fn admin_user_id() -> Uuid {
        let username = ENVIRONMENT_SERVICE
            .username
            .clone()
            .unwrap_or_else(|| "postgres".to_string());
        app_state()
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

    fn insert_episode(
        podcast_id: &str,
        episode_id: &str,
        guid: &str,
        title: &str,
    ) -> PodcastEpisode {
        diesel::insert_into(pe_dsl::podcast_episodes)
            .values((
                pe_dsl::id.eq(podfetch_domain::ids::new_id().to_string()),
                pe_dsl::podcast_id.eq(podcast_id.to_string()),
                pe_dsl::episode_id.eq(episode_id.to_string()),
                pe_dsl::name.eq(title.to_string()),
                pe_dsl::url.eq(format!("https://example.com/{episode_id}.mp3")),
                pe_dsl::date_of_recording.eq("2026-03-01T00:00:00Z".to_string()),
                pe_dsl::image_url.eq("http://localhost:8080/ui/default.jpg".to_string()),
                pe_dsl::total_time.eq(1800),
                pe_dsl::description.eq("podcast episode test".to_string()),
                pe_dsl::guid.eq(guid.to_string()),
                pe_dsl::episode_numbering_processed.eq(false),
            ))
            .execute(&mut get_connection())
            .unwrap();
        crate::test_support::tests::episode_by_feed_id(episode_id)
    }

    #[tokio::test]
    async fn test_retrieve_episode_sample_format() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .post("/api/v1/episodes/formatting")
            .json(&json!({
                "content": "{episodeTitle}-{episodeDate}"
            }))
            .await;
        assert_eq!(response.status_code(), 200);
        assert_eq!(response.json::<String>(), "My Homelab-2023-12-24");
    }

    #[tokio::test]
    async fn test_find_all_podcast_episodes_and_get_single_by_id() {
        let server = handle_test_startup().await;

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Episode Query Podcast",
                "episode-query",
                "https://example.com/episode-query.xml",
                "http://localhost:8080/ui/default.jpg",
                "episode-query",
            )
            .unwrap();
        let inserted_episode = insert_episode(
            &podcast.id,
            "episode-query-1",
            "episode-query-guid-1",
            "Episode Query 1",
        );

        let list_response = server
            .test_server
            .get(&format!("/api/v1/podcasts/{}/episodes", podcast.id))
            .await;
        assert_eq!(list_response.status_code(), 200);
        let payload = list_response.json::<serde_json::Value>();
        assert_eq!(payload.as_array().unwrap().len(), 1);
        assert_eq!(
            payload[0]["podcastEpisode"]["episode_id"],
            json!("episode-query-1")
        );

        let get_response = server
            .test_server
            .get(&format!("/api/v1/episodes/{}", inserted_episode.episode_id))
            .await;
        assert_eq!(get_response.status_code(), 200);
        let single_payload = get_response.json::<serde_json::Value>();
        assert_eq!(
            single_payload["podcastEpisode"]["episode_id"],
            json!("episode-query-1")
        );
    }

    #[tokio::test]
    async fn test_get_podcast_episode_by_id_returns_not_found_for_unknown_id() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .get("/api/v1/episodes/does-not-exist")
            .await;
        assert_eq!(response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_like_podcast_episode_persists_favorite() {
        let server = handle_test_startup().await;

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Like Podcast",
                "like-podcast",
                "https://example.com/like.xml",
                "http://localhost:8080/ui/default.jpg",
                "like-podcast",
            )
            .unwrap();
        let inserted_episode = insert_episode(
            &podcast.id,
            "like-episode-1",
            "like-guid-1",
            "Like Episode 1",
        );

        let response = server
            .test_server
            .put(&format!(
                "/api/v1/podcasts/{}/episodes/favor",
                inserted_episode.id
            ))
            .json(&json!({"favored": true}))
            .await;
        assert_eq!(response.status_code(), 200);

        let favorite = crate::test_support::tests::app_state()
            .favorite_podcast_episode_service
            .get_by_user_id_and_episode_id(
                admin_user_id(),
                Uuid::parse_str(&inserted_episode.id).unwrap(),
            )
            .unwrap();
        assert!(favorite.is_some());
        assert!(favorite.unwrap().favorite);
    }

    #[tokio::test]
    async fn test_get_available_podcasts_not_in_webview_uses_local_subscriptions() {
        let server = handle_test_startup().await;

        diesel::insert_into(subs_dsl::subscriptions)
            .values((
                subs_dsl::id.eq(Uuid::new_v4().to_string()),
                subs_dsl::user_id.eq(admin_user_id().to_string()),
                subs_dsl::device.eq("phone".to_string()),
                subs_dsl::podcast.eq("https://example.com/not-present.xml".to_string()),
                subs_dsl::created.eq(Utc::now().naive_utc()),
                subs_dsl::deleted.eq::<Option<chrono::NaiveDateTime>>(None),
            ))
            .execute(&mut get_connection())
            .unwrap();
        // A subscribed feed the catalog already has is not offered.
        crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Already Here",
                "already-here",
                "https://example.com/already-here.xml",
                "http://localhost:8080/ui/default.jpg",
                "already-here",
            )
            .unwrap();
        diesel::insert_into(subs_dsl::subscriptions)
            .values((
                subs_dsl::id.eq(Uuid::new_v4().to_string()),
                subs_dsl::user_id.eq(admin_user_id().to_string()),
                subs_dsl::device.eq("phone".to_string()),
                subs_dsl::podcast.eq("https://example.com/already-here.xml".to_string()),
                subs_dsl::created.eq(Utc::now().naive_utc()),
                subs_dsl::deleted.eq::<Option<chrono::NaiveDateTime>>(None),
            ))
            .execute(&mut get_connection())
            .unwrap();

        // Nor is one it has under the URL the feed moved to.
        let moved = crate::test_support::tests::app_state()
            .podcasts
            .find_by_rss_feed("https://example.com/already-here.xml")
            .unwrap()
            .unwrap();
        DieselPodcastRepository::new(crate::test_support::tests::test_database())
            .move_feed(moved.id, "https://example.com/moved.xml")
            .unwrap();

        let response = server
            .test_server
            .get("/api/v1/podcasts/available/gpodder")
            .await;
        assert_eq!(response.status_code(), 200);

        let available = response.json::<serde_json::Value>();
        assert_eq!(available.as_array().unwrap().len(), 1);
        assert_eq!(available[0]["device"], json!("phone"));
        assert_eq!(
            available[0]["podcast"],
            json!("https://example.com/not-present.xml")
        );
    }

    #[tokio::test]
    async fn test_get_timeline_returns_items_without_external_calls() {
        let server = handle_test_startup().await;

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Timeline Podcast",
                "timeline-podcast",
                "https://example.com/timeline.xml",
                "http://localhost:8080/ui/default.jpg",
                "timeline-podcast",
            )
            .unwrap();
        insert_episode(
            &podcast.id,
            "timeline-episode-1",
            "timeline-guid-1",
            "Timeline Episode 1",
        );

        let response = server
            .test_server
            .get("/api/v1/podcasts/timeline?favoredOnly=false&notListened=false&favoredEpisodes=false")
            .await;
        assert_eq!(response.status_code(), 200);
        let payload = response.json::<serde_json::Value>();
        assert!(payload["totalElements"].as_i64().unwrap() >= 1);
        assert!(!payload["data"].as_array().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_find_all_chapters_of_episode_returns_empty_when_none_exist() {
        let server = handle_test_startup().await;

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Chapter Podcast",
                "chapter-podcast",
                "https://example.com/chapter.xml",
                "http://localhost:8080/ui/default.jpg",
                "chapter-podcast",
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            "chapter-episode-1",
            "chapter-guid-1",
            "Chapter Episode 1",
        );

        let response = server
            .test_server
            .get(&format!(
                "/api/v1/podcasts/episodes/{}/chapters",
                episode.id
            ))
            .await;
        assert_eq!(response.status_code(), 200);
        let payload = response.json::<serde_json::Value>();
        assert!(payload.as_array().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_delete_podcast_episode_locally_marks_episode_deleted() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("delete-local-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Delete Local Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("delete-local-episode-{unique}"),
            &format!("delete-local-guid-{unique}"),
            "Delete Local Episode",
        );

        let response = server
            .test_server
            .delete(&format!("/api/v1/episodes/{}/download", episode.episode_id))
            .await;
        assert_eq!(response.status_code(), 204);

        let persisted = crate::test_support::tests::episode_by_feed_id(&episode.episode_id);
        assert!(persisted.deleted);
    }

    #[tokio::test]
    async fn test_delete_podcast_episode_locally_returns_not_found_for_unknown_id() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .delete("/api/v1/episodes/does-not-exist/download")
            .await;
        assert_eq!(response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_like_podcast_episode_rejects_invalid_payload() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("invalid-like-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Invalid Like Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("invalid-like-episode-{unique}"),
            &format!("invalid-like-guid-{unique}"),
            "Invalid Like Episode",
        );

        let response = server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/episodes/favor", episode.id))
            .json(&json!({ "favored": "yes" }))
            .await;
        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_admin_episode_handlers_return_forbidden_for_non_admin_user() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let non_admin = non_admin_user();

        let available_result = super::get_available_podcasts_not_in_webview(
            State(app_state()),
            Extension(Principal::from(&non_admin.clone())),
        )
        .await;
        match available_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for get_available_podcasts_not_in_webview"),
        }

        let download_result = super::download_podcast_episodes_of_podcast(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&non_admin.clone())),
            Path("episode-id".to_string()),
        )
        .await;
        match download_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for download_podcast_episodes_of_podcast"),
        }

        let delete_result = super::delete_podcast_episode_locally(
            State(crate::test_support::tests::app_state()),
            Path("episode-id".to_string()),
            Extension(Principal::from(&non_admin)),
        )
        .await;
        match delete_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error for delete_podcast_episode_locally"),
        }
    }

    #[tokio::test]
    async fn test_download_unknown_episode_is_noop_and_returns_ok() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .put("/api/v1/podcasts/does-not-exist/episodes/download")
            .await;
        assert_eq!(response.status_code(), 200);
    }

    fn mark_episode_downloaded(episode: &PodcastEpisode, file_episode_path: &str) {
        crate::test_support::tests::change_episode_files(episode, |e| {
            e.download_location = Some("Local".to_string());
            e.download_time = Some(Utc::now().naive_utc());
            e.file_episode_path = Some(file_episode_path.to_string());
            e.file_image_path = None;
        });
    }

    #[tokio::test]
    async fn test_resync_db_clears_flags_for_missing_files() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("resync-db-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Resync DB Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("resync-db-episode-{unique}"),
            &format!("resync-db-guid-{unique}"),
            "Resync DB Episode",
        );
        // Mark downloaded with a path that does not exist on disk.
        mark_episode_downloaded(&episode, "./podcasts/definitely-not-a-real-file.mp3");

        let response = server
            .test_server
            .post(&format!(
                "/api/v1/podcasts/{}/episodes/resync-db",
                podcast.id
            ))
            .await;
        assert_eq!(response.status_code(), 200);
        let body = response.json::<serde_json::Value>();
        assert_eq!(body["affected"], json!(1));

        let persisted = crate::test_support::tests::episode_by_id(&episode.id.clone());
        assert!(persisted.download_location.is_none());
        assert!(persisted.file_episode_path.is_none());
        assert!(persisted.download_time.is_none());
    }

    #[tokio::test]
    async fn test_delete_all_downloaded_files_removes_files_and_clears_flags() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("delete-all-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Delete All Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("delete-all-episode-{unique}"),
            &format!("delete-all-guid-{unique}"),
            "Delete All Episode",
        );
        // Create a real file on disk so cleanup has something to remove.
        let file_path = std::env::temp_dir()
            .join(format!("delete-all-{unique}.mp3"))
            .to_string_lossy()
            .to_string();
        std::fs::write(&file_path, b"hello").unwrap();
        mark_episode_downloaded(&episode, &file_path);

        let response = server
            .test_server
            .delete(&format!(
                "/api/v1/podcasts/{}/episodes/downloads",
                podcast.id
            ))
            .await;
        assert_eq!(response.status_code(), 200);
        let body = response.json::<serde_json::Value>();
        assert_eq!(body["affected"], json!(1));

        assert!(
            !std::path::Path::new(&file_path).exists(),
            "file should have been removed"
        );
        let persisted = crate::test_support::tests::episode_by_id(&episode.id.clone());
        assert!(persisted.download_location.is_none());
        assert!(persisted.file_episode_path.is_none());
        // Unlike single-episode delete, the `deleted` flag must stay false so
        // the episode can be re-downloaded by the scheduler.
        assert!(!persisted.deleted);
    }

    #[tokio::test]
    async fn test_download_all_missing_returns_accepted() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("download-all-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Download All Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();

        let response = server
            .test_server
            .post(&format!(
                "/api/v1/podcasts/{}/episodes/download-all",
                podcast.id
            ))
            .await;
        assert_eq!(response.status_code(), 202);
    }

    #[tokio::test]
    async fn test_download_range_returns_accepted() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("download-range-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Download Range Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();

        let response = server
            .test_server
            .post(&format!(
                "/api/v1/podcasts/{}/episodes/download-range",
                podcast.id
            ))
            .json(&json!({ "from": 1, "to": 2 }))
            .await;
        assert_eq!(response.status_code(), 202);
    }

    #[tokio::test]
    async fn test_resync_files_returns_accepted() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("resync-files-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Resync Files Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();

        let response = server
            .test_server
            .post(&format!(
                "/api/v1/podcasts/{}/episodes/resync-files",
                podcast.id
            ))
            .await;
        assert_eq!(response.status_code(), 202);
    }

    #[tokio::test]
    async fn test_batch_actions_reject_non_admin_users() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        // Batch operations touch every episode of a podcast and so are
        // restricted to admins. Neither a regular user nor an uploader may
        // invoke them, even though uploaders can trigger single-episode
        // downloads elsewhere.
        let regular_user = non_admin_user();
        let mut uploader = non_admin_user();
        uploader.role = "uploader".to_string();

        for caller in [regular_user, uploader] {
            let download_all = super::download_all_missing_episodes(
                State(crate::test_support::tests::app_state()),
                Extension(Principal::from(&caller.clone())),
                Path("1".to_string()),
            )
            .await;
            match download_all {
                Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
                Ok(_) => panic!("expected forbidden for download_all_missing_episodes"),
            }

            let resync_files = super::resync_files_for_podcast(
                State(crate::test_support::tests::app_state()),
                Extension(Principal::from(&caller.clone())),
                Path("1".to_string()),
            )
            .await;
            match resync_files {
                Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
                Ok(_) => panic!("expected forbidden for resync_files_for_podcast"),
            }

            let resync_db = super::resync_db_for_podcast(
                State(crate::test_support::tests::app_state()),
                Extension(Principal::from(&caller.clone())),
                Path("1".to_string()),
            )
            .await;
            match resync_db {
                Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
                Ok(_) => panic!("expected forbidden for resync_db_for_podcast"),
            }

            let download_range = super::download_episode_range(
                State(crate::test_support::tests::app_state()),
                Extension(Principal::from(&caller.clone())),
                Path("1".to_string()),
                axum::Json(super::DownloadRange { from: 1, to: 5 }),
            )
            .await;
            match download_range {
                Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
                Ok(_) => panic!("expected forbidden for download_episode_range"),
            }

            let delete_all = super::delete_all_downloaded_files(
                State(crate::test_support::tests::app_state()),
                Extension(Principal::from(&caller)),
                Path("1".to_string()),
            )
            .await;
            match delete_all {
                Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
                Ok(_) => panic!("expected forbidden for delete_all_downloaded_files"),
            }
        }
    }

    #[tokio::test]
    async fn test_delete_all_downloaded_files_preserves_favorited_episodes() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let slug = format!("delete-keeps-fav-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("Delete Keeps Favorite Podcast"),
                &slug,
                &format!("https://example.com/{slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &slug,
            )
            .unwrap();
        let fav_episode = insert_episode(
            &podcast.id,
            &format!("fav-episode-{unique}"),
            &format!("fav-guid-{unique}"),
            "Favorite Episode",
        );
        let plain_episode = insert_episode(
            &podcast.id,
            &format!("plain-episode-{unique}"),
            &format!("plain-guid-{unique}"),
            "Plain Episode",
        );
        let fav_file = std::env::temp_dir()
            .join(format!("fav-{unique}.mp3"))
            .to_string_lossy()
            .to_string();
        let plain_file = std::env::temp_dir()
            .join(format!("plain-{unique}.mp3"))
            .to_string_lossy()
            .to_string();
        std::fs::write(&fav_file, b"favorite").unwrap();
        std::fs::write(&plain_file, b"plain").unwrap();
        mark_episode_downloaded(&fav_episode, &fav_file);
        mark_episode_downloaded(&plain_episode, &plain_file);
        crate::test_support::tests::app_state()
            .favorite_podcast_episode_service
            .set_favorite(
                admin_user_id(),
                Uuid::parse_str(&fav_episode.id).unwrap(),
                true,
            )
            .unwrap();

        let response = server
            .test_server
            .delete(&format!(
                "/api/v1/podcasts/{}/episodes/downloads",
                podcast.id
            ))
            .await;
        assert_eq!(response.status_code(), 200);
        let body = response.json::<serde_json::Value>();
        assert_eq!(body["affected"], json!(1));

        // Favorite survives; plain episode is wiped.
        assert!(
            std::path::Path::new(&fav_file).exists(),
            "favorited file should have been spared"
        );
        assert!(
            !std::path::Path::new(&plain_file).exists(),
            "non-favorite file should have been removed"
        );

        let fav_persisted = crate::test_support::tests::episode_by_id(&fav_episode.id);
        assert!(fav_persisted.download_location.is_some());

        let plain_persisted = crate::test_support::tests::episode_by_id(&plain_episode.id);
        assert!(plain_persisted.download_location.is_none());

        // Clean up the favorite file we left behind.
        std::fs::remove_file(&fav_file).ok();
    }

    #[tokio::test]
    async fn test_batch_actions_reject_non_integer_podcast_id() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .post("/api/v1/podcasts/not-a-number/episodes/resync-db")
            .await;
        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_mark_all_episodes_played_and_unplayed() {
        let server = handle_test_startup().await;
        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Mark Played Podcast",
                "mark-played",
                "https://example.com/mark-played.xml",
                "http://localhost:8080/ui/default.jpg",
                "mark-played",
            )
            .unwrap();
        for i in 0..3 {
            insert_episode(
                &podcast.id,
                &format!("mark-played-{i}"),
                &format!("mark-played-guid-{i}"),
                &format!("Mark Played {i}"),
            );
        }
        // Some feeds reuse the same enclosure URL for several episodes.
        {
            use diesel::RunQueryDsl;
            diesel::update(pe_dsl::podcast_episodes.filter(pe_dsl::podcast_id.eq(&podcast.id)))
                .set(pe_dsl::url.eq("https://example.com/same.mp3"))
                .execute(&mut get_connection())
                .unwrap();
        }
        let unplayed = |server: &crate::test_support::tests::TestServerWrapper| {
            server.test_server.get(&format!(
                "/api/v1/podcasts/{}/episodes?only_unlistened=true",
                podcast.id
            ))
        };
        assert_eq!(
            unplayed(&server)
                .await
                .json::<serde_json::Value>()
                .as_array()
                .unwrap()
                .len(),
            3
        );

        let response = server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/episodes/played", podcast.id))
            .json(&json!({ "played": true }))
            .await;
        assert_eq!(response.status_code(), 200);
        assert_eq!(response.json::<serde_json::Value>()["changed"], json!(3));
        assert!(
            unplayed(&server)
                .await
                .json::<serde_json::Value>()
                .as_array()
                .unwrap()
                .is_empty()
        );

        // Marking does not count as listening time.
        let events = crate::test_support::tests::app_state()
            .listening_events
            .get_by_user_and_range(admin_user_id(), None, None)
            .unwrap();
        assert!(events.is_empty());

        // Repeating is a no-op.
        let response = server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/episodes/played", podcast.id))
            .json(&json!({ "played": true }))
            .await;
        assert_eq!(response.json::<serde_json::Value>()["changed"], json!(0));

        let response = server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/episodes/played", podcast.id))
            .json(&json!({ "played": false }))
            .await;
        assert_eq!(response.json::<serde_json::Value>()["changed"], json!(3));
        assert_eq!(
            unplayed(&server)
                .await
                .json::<serde_json::Value>()
                .as_array()
                .unwrap()
                .len(),
            3
        );
    }

    fn podcast_with_directory(directory: &str) -> String {
        let name = format!("Delete Test {}", Uuid::new_v4().simple());
        crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &name,
                &name,
                &format!("https://example.com/{}.xml", Uuid::new_v4().simple()),
                "http://localhost:8080/ui/default.jpg",
                directory,
            )
            .unwrap()
            .id
            .clone()
    }

    fn favorite_rows_for_podcast(podcast_id: &str) -> i64 {
        use podfetch_persistence::schema::favorite_podcast_episodes::dsl as fpe;
        let episode_ids: Vec<String> = pe_dsl::podcast_episodes
            .filter(pe_dsl::podcast_id.eq(podcast_id))
            .select(pe_dsl::id)
            .load(&mut get_connection())
            .unwrap();
        fpe::favorite_podcast_episodes
            .filter(fpe::episode_id.eq_any(episode_ids))
            .count()
            .get_result(&mut get_connection())
            .unwrap()
    }

    fn episode_rows_for_podcast(podcast_id: &str) -> i64 {
        pe_dsl::podcast_episodes
            .filter(pe_dsl::podcast_id.eq(podcast_id))
            .count()
            .get_result(&mut get_connection())
            .unwrap()
    }

    fn temp_podcast_dir() -> std::path::PathBuf {
        std::env::temp_dir()
            .join("podfetch-delete-tests")
            .join(Uuid::new_v4().simple().to_string())
    }

    #[tokio::test]
    async fn test_delete_podcast_with_favourited_episode() {
        let server = handle_test_startup().await;
        let podcast_id = podcast_with_directory(temp_podcast_dir().to_str().unwrap());
        let episode = insert_episode(&podcast_id, "fav-delete-1", "fav-delete-guid-1", "Fav 1");
        insert_episode(&podcast_id, "fav-delete-2", "fav-delete-guid-2", "Fav 2");
        crate::test_support::tests::app_state()
            .favorite_podcast_episode_service
            .set_favorite(admin_user_id(), Uuid::parse_str(&episode.id).unwrap(), true)
            .unwrap();
        assert_eq!(favorite_rows_for_podcast(&podcast_id), 1);

        let response = server
            .test_server
            .delete(&format!("/api/v1/podcasts/{podcast_id}"))
            .json(&json!({ "delete_files": false }))
            .await;
        assert_eq!(response.status_code(), 200, "{}", response.text());

        assert_eq!(episode_rows_for_podcast(&podcast_id), 0);
        assert_eq!(favorite_rows_for_podcast(&podcast_id), 0);
        let get = server
            .test_server
            .get(&format!("/api/v1/podcasts/{podcast_id}"))
            .await;
        assert_eq!(get.status_code(), 404);
    }

    #[tokio::test]
    async fn test_delete_podcast_files_when_directory_is_already_gone() {
        let server = handle_test_startup().await;
        let missing = temp_podcast_dir();
        assert!(!missing.exists());
        let podcast_id = podcast_with_directory(missing.to_str().unwrap());
        insert_episode(&podcast_id, "gone-dir-1", "gone-dir-guid-1", "Gone 1");

        let response = server
            .test_server
            .delete(&format!("/api/v1/podcasts/{podcast_id}"))
            .json(&json!({ "delete_files": true }))
            .await;
        assert_eq!(response.status_code(), 200, "{}", response.text());
        assert_eq!(episode_rows_for_podcast(&podcast_id), 0);
    }

    #[tokio::test]
    async fn test_delete_podcast_removes_its_directory() {
        let server = handle_test_startup().await;
        let directory = temp_podcast_dir();
        std::fs::create_dir_all(directory.join("Episode 1")).unwrap();
        std::fs::write(directory.join("Episode 1").join("podcast.mp3"), b"audio").unwrap();
        let podcast_id = podcast_with_directory(directory.to_str().unwrap());
        insert_episode(&podcast_id, "dir-delete-1", "dir-delete-guid-1", "Dir 1");

        let response = server
            .test_server
            .delete(&format!("/api/v1/podcasts/{podcast_id}"))
            .json(&json!({ "delete_files": true }))
            .await;
        assert_eq!(response.status_code(), 200, "{}", response.text());
        assert!(!directory.exists(), "podcast directory should be removed");
    }
}
