use crate::app_state::AppState;
use crate::gpodder::{
    EpisodeActionPostResponse, EpisodeActionResponse, EpisodeSinceRequest, ensure_session_user,
    map_gpodder_error, parse_since_epoch,
};
use crate::history::{EpisodeDto, map_episode_dto_to_episode, map_episode_to_dto};
use axum::extract::{Path, Query, State};
use axum::{Extension, Json};
use common_infrastructure::error::CustomError;
use common_infrastructure::path::trim_from_path;
use common_infrastructure::time::get_current_timestamp;
use podfetch_identity::domain::session::Session;
use serde::Serialize;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

#[utoipa::path(
    get,
    path="/episodes/{username}",
    responses(
        (status = 200, description = "Gets the episode actions of a user."),
        (status = 403, description = "Forbidden"),
    ),
    tag="gpodder"
)]
pub async fn get_episode_actions(
    State(state): State<AppState>,
    Extension(flag): Extension<Session>,
    Query(since): Query<EpisodeSinceRequest>,
    Path(username): Path<String>,
) -> Result<Json<EpisodeActionResponse>, CustomError> {
    let username = trim_from_path(&username);
    ensure_session_user::<CustomError>(&flag.username, username.0).map_err(map_gpodder_error)?;
    let since_date = parse_since_epoch::<CustomError>(since.since).map_err(map_gpodder_error)?;
    let mut actions = state.watchtime_service.get_actions_by_username(
        username.0,
        since_date,
        since.device.clone(),
        since.aggregate.clone(),
        since.podcast.clone(),
    )?;

    if let Some(device) = since.device.clone() {
        actions.iter_mut().for_each(|a| {
            a.device = device.clone();
        });
    }

    Ok(Json(EpisodeActionResponse {
        actions: actions
            .iter()
            .map(|episode| map_episode_to_dto(&episode.clone()))
            .collect(),
        timestamp: get_current_timestamp(),
    }))
}

#[
    utoipa::path(
        post,
        path="/episodes/{username}",
        responses(
            (status = 200, description = "Uploads episode actions."),
            (status = 403, description = "Forbidden"),
        ),
        tag="gpodder"
    )
]
pub async fn upload_episode_actions(
    State(state): State<AppState>,
    Path(username): Path<String>,
    Extension(flag): Extension<Session>,
    Json(podcast_episode): Json<Vec<EpisodeDto>>,
) -> Result<Json<EpisodeActionPostResponse>, CustomError> {
    let username = trim_from_path(&username);
    ensure_session_user::<CustomError>(&flag.username, username.0).map_err(map_gpodder_error)?;
    let listener = state.watchtime_service.listener(username.0)?;
    for episode in &podcast_episode {
        let episode = map_episode_dto_to_episode(episode, &listener);
        state.watchtime_service.upsert_episode_by_guid(episode)?;
    }
    Ok(Json(EpisodeActionPostResponse {
        update_urls: vec![],
        timestamp: get_current_timestamp(),
    }))
}

#[derive(Serialize)]
pub struct GpodderFavoriteEpisode {
    pub title: String,
    pub url: String,
    pub podcast_title: String,
    pub podcast_url: String,
}

#[utoipa::path(
    get,
    path="/favorites/{username}",
    responses(
        (status = 200, description = "Gets the user's favorite episodes."),
        (status = 403, description = "Forbidden"),
    ),
    tag="gpodder"
)]
pub async fn get_favorites(
    State(state): State<AppState>,
    Path(username): Path<String>,
    Extension(flag): Extension<Session>,
) -> Result<Json<Vec<GpodderFavoriteEpisode>>, CustomError> {
    let username = trim_from_path(&username);
    ensure_session_user::<CustomError>(&flag.username, username.0).map_err(map_gpodder_error)?;

    let favorites = state
        .favorite_podcast_episode_service
        .get_favorites_by_user_id(flag.user_id)?;

    let mut result = Vec::new();
    for fav in favorites {
        if let Ok(Some(episode)) = state
            .episodes
            .get_podcast_episode_by_internal_id(fav.episode_id)
            && let Ok(podcast_uuid) = uuid::Uuid::parse_str(&episode.podcast_id)
            && let Ok(podcast) = state.podcasts.get_podcast(podcast_uuid)
        {
            result.push(GpodderFavoriteEpisode {
                title: episode.name,
                url: episode.url,
                podcast_title: podcast.name.clone(),
                podcast_url: podcast.rssfeed.clone(),
            });
        }
    }

    Ok(Json(result))
}

pub fn get_gpodder_episodes_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_episode_actions))
        .routes(routes!(upload_episode_actions))
        .routes(routes!(get_favorites))
}

#[cfg(test)]
pub mod tests {
    use crate::app_state::AppState;
    use crate::gpodder_api::auth::test_support::tests::create_auth_gpodder;
    use crate::gpodder_api::episodes::gpodder_episodes::EpisodeActionResponse;
    use crate::test_support::tests::handle_test_startup;
    use crate::test_utils::test_builder::user_test_builder::tests::UserTestDataBuilder;

    fn app_state() -> AppState {
        crate::test_support::tests::app_state()
    }

    #[tokio::test]
    async fn test_get_episodes_action() {
        let mut test_server = handle_test_startup().await;
        let state = app_state();
        let user = state
            .user_admin_service
            .create_user(UserTestDataBuilder::new().build())
            .unwrap();
        create_auth_gpodder(&mut test_server, &user).await;
        let resp = test_server
            .test_server
            .get(&format!("/api/2/episodes/{}?since=0", user.username))
            .await;
        assert_eq!(resp.status_code(), 200);
        let json = resp.json::<EpisodeActionResponse>();
        assert_eq!(json.actions.len(), 0);
    }

    #[tokio::test]
    async fn test_guid_fallback_updates_existing_episode_action() {
        let mut test_server = handle_test_startup().await;
        let state = app_state();
        let user = state
            .user_admin_service
            .create_user(UserTestDataBuilder::new().build())
            .unwrap();
        create_auth_gpodder(&mut test_server, &user).await;

        let guid = uuid::Uuid::new_v4().to_string();
        let timestamp = "2026-01-01T12:00:00";

        // Upload episode action with original URL
        let resp = test_server
            .test_server
            .post(&format!("/api/2/episodes/{}", user.username))
            .json(&serde_json::json!([{
                "podcast": "https://example.com/feed.xml",
                "episode": "https://example.com/episode1.mp3",
                "guid": guid,
                "action": "play",
                "device": "device-a",
                "timestamp": timestamp,
                "started": 0,
                "position": 60,
                "total": 300
            }]))
            .await;
        assert_eq!(resp.status_code(), 200);

        // Upload same episode with a local URL but same GUID — should update, not duplicate
        let resp = test_server
            .test_server
            .post(&format!("/api/2/episodes/{}", user.username))
            .json(&serde_json::json!([{
                "podcast": "http://192.168.1.50:8000/rss/1",
                "episode": "http://192.168.1.50:8000/podcasts/episode1.mp3",
                "guid": guid,
                "action": "play",
                "device": "device-b",
                "timestamp": "2026-01-01T12:05:00",
                "started": 60,
                "position": 180,
                "total": 300
            }]))
            .await;
        assert_eq!(resp.status_code(), 200);

        // Fetch all actions — should have updated position, not two separate entries
        let resp = test_server
            .test_server
            .get(&format!("/api/2/episodes/{}?since=0", user.username))
            .await;
        assert_eq!(resp.status_code(), 200);
        let json = resp.json::<EpisodeActionResponse>();

        let matching: Vec<_> = json
            .actions
            .iter()
            .filter(|a| a.guid.as_deref() == Some(&guid))
            .collect();

        assert_eq!(
            matching.len(),
            1,
            "GUID fallback should update existing entry, not create a duplicate"
        );
        assert_eq!(
            matching[0].position,
            Some(180),
            "Position should be updated to 180"
        );
    }

    /// AntennaPod downloads an episode first and plays it later.
    #[tokio::test]
    async fn a_play_after_a_download_is_stored_as_a_play_with_its_total() {
        let mut test_server = handle_test_startup().await;
        let user = app_state()
            .user_admin_service
            .create_user(UserTestDataBuilder::new().build())
            .unwrap();
        create_auth_gpodder(&mut test_server, &user).await;
        let guid = uuid::Uuid::new_v4().to_string();
        let action = |extra: serde_json::Value| {
            let mut action = serde_json::json!({
                "podcast": "https://example.com/feed.xml",
                "episode": "https://example.com/b.mp3",
                "guid": guid,
                "device": "phone",
            });
            action
                .as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            serde_json::json!([action])
        };
        let url = format!("/api/2/episodes/{}", user.username);

        for upload in [
            action(serde_json::json!({"action": "download", "timestamp": "2026-12-24T09:00:00"})),
            action(
                serde_json::json!({"action": "play", "timestamp": "2026-12-24T10:00:00",
                "started": 0, "position": 200, "total": 300}),
            ),
            // Without a total the known one stays.
            action(
                serde_json::json!({"action": "play", "timestamp": "2026-12-24T11:00:00",
                "started": 200, "position": 250}),
            ),
            // Downloading it once more does not take the progress away.
            action(serde_json::json!({"action": "download", "timestamp": "2026-12-24T12:00:00"})),
        ] {
            let response = test_server.test_server.post(&url).json(&upload).await;
            assert_eq!(response.status_code(), 200);
        }

        let actions = test_server
            .test_server
            .get(&format!("{url}?since=0"))
            .await
            .json::<EpisodeActionResponse>()
            .actions;
        assert_eq!(actions.len(), 1);
        assert_eq!(actions[0].action, crate::history::EpisodeAction::Play);
        assert_eq!(actions[0].position, Some(250));
        assert_eq!(actions[0].total, Some(300));
    }

    #[tokio::test]
    async fn test_get_favorites_empty() {
        let mut test_server = handle_test_startup().await;
        let state = app_state();
        let user = state
            .user_admin_service
            .create_user(UserTestDataBuilder::new().build())
            .unwrap();
        create_auth_gpodder(&mut test_server, &user).await;

        let resp = test_server
            .test_server
            .get(&format!("/api/2/favorites/{}.json", user.username))
            .await;
        assert_eq!(resp.status_code(), 200);
        let json = resp.json::<Vec<serde_json::Value>>();
        assert!(json.is_empty());
    }

    fn insert_podcast_episode(podcast_id: &str, guid: &str) -> String {
        use crate::test_support::tests::test_connection as get_connection;
        use diesel::{ExpressionMethods, RunQueryDsl};

        use podfetch_persistence::schema::podcast_episodes::dsl as pe_dsl;

        let episode_id = format!("gpodder-stats-{guid}");
        diesel::insert_into(pe_dsl::podcast_episodes)
            .values((
                pe_dsl::id.eq(podfetch_domain::ids::new_id().to_string()),
                pe_dsl::podcast_id.eq(podcast_id.to_string()),
                pe_dsl::episode_id.eq(episode_id.clone()),
                pe_dsl::name.eq("GPodder stats episode".to_string()),
                pe_dsl::url.eq(format!("https://example.com/{episode_id}.mp3")),
                pe_dsl::date_of_recording.eq("2026-02-27T00:00:00Z".to_string()),
                pe_dsl::image_url.eq("http://localhost:8080/ui/default.jpg".to_string()),
                pe_dsl::total_time.eq(1800),
                pe_dsl::description.eq("test description".to_string()),
                pe_dsl::guid.eq(guid.to_string()),
                pe_dsl::episode_numbering_processed.eq(false),
            ))
            .execute(&mut get_connection())
            .unwrap();
        episode_id
    }

    #[tokio::test]
    async fn test_play_actions_create_listening_events() {
        let mut test_server = handle_test_startup().await;
        let state = app_state();
        let user = state
            .user_admin_service
            .create_user(UserTestDataBuilder::new().build())
            .unwrap();
        create_auth_gpodder(&mut test_server, &user).await;

        let podcast = state
            .podcasts
            .add_podcast_to_database(
                "GPodder Stats Podcast",
                "gpodder-stats",
                "https://example.com/gpodder-stats.xml",
                "http://localhost:8080/ui/default.jpg",
                "gpodder-stats",
            )
            .unwrap();
        let guid = uuid::Uuid::new_v4().to_string();
        let episode_id = insert_podcast_episode(&podcast.id, &guid);

        let first_play = serde_json::json!([{
            "podcast": "https://example.com/gpodder-stats.xml",
            "episode": "https://example.com/some-episode.mp3",
            "guid": guid,
            "action": "play",
            "device": "phone",
            "timestamp": "2026-01-01T12:00:00",
            "started": 0,
            "position": 120,
            "total": 1800
        }]);
        for _ in 0..2 {
            // Uploading the same action twice must not count it twice.
            let resp = test_server
                .test_server
                .post(&format!("/api/2/episodes/{}", user.username))
                .json(&first_play)
                .await;
            assert_eq!(resp.status_code(), 200);
        }

        let resp = test_server
            .test_server
            .post(&format!("/api/2/episodes/{}", user.username))
            .json(&serde_json::json!([
                {
                    "podcast": "http://192.168.1.50:8000/rss/1",
                    "episode": "http://192.168.1.50:8000/podcasts/episode1.mp3",
                    "guid": guid,
                    "action": "play",
                    "device": "phone",
                    "timestamp": "2026-01-01T12:10:00",
                    "started": 120,
                    "position": 300,
                    "total": 1800
                },
                {
                    "podcast": "https://example.com/gpodder-stats.xml",
                    "episode": "https://example.com/some-episode.mp3",
                    "guid": guid,
                    "action": "download",
                    "device": "phone",
                    "timestamp": "2026-01-01T12:11:00"
                }
            ]))
            .await;
        assert_eq!(resp.status_code(), 200);

        let events = crate::test_support::tests::app_state()
            .listening_events
            .get_by_user_and_range(user.id, None, None)
            .unwrap();
        assert_eq!(events.len(), 2, "one listening event per new play action");
        assert!(events.iter().all(|e| e.device == "phone"));
        assert!(events.iter().all(|e| e.podcast_episode_id == episode_id));
        assert_eq!(events.iter().map(|e| e.delta_seconds).sum::<i32>(), 300);
        assert_eq!(events[1].start_position, 120);
        assert_eq!(events[1].end_position, 300);
    }
}
