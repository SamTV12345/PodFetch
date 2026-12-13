use crate::app_state::AppState;
use crate::auth_middleware::FeedApiKey;
use crate::controllers::podcast_episode_controller::PodcastEpisodeWithHistory;
use crate::controllers::podcast_episode_controller::resolve_episode_uuid;
use crate::playlist;
use crate::playlist::PlaylistDto as WebPlaylistDto;
pub use crate::playlist::PlaylistDtoPost;
use crate::url_rewriting::{normalize_server_url, resolve_server_url_from_headers};
use crate::usecases::smart_playlist::{SmartPlaylistRules, smart_playlist_items};
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::{Extension, Json};
use common_infrastructure::error::CustomError;
use podfetch_identity::api::Principal;
use reqwest::StatusCode;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

pub type PlaylistDto = WebPlaylistDto<PodcastEpisodeWithHistory>;

/// The playlist services build episode URLs without the server URL, so a local
/// file comes out as `podcasts/...`. The browser resolves that against the page
/// (`/ui/playlist/...`) and gets the UI's index.html instead of the audio.
/// Prefix such relative URLs with the server URL, like the other endpoints do.
fn absolutize_urls(items: &mut [PodcastEpisodeWithHistory], server_url: &str) {
    if server_url.is_empty() {
        return;
    }
    let base = normalize_server_url(server_url);
    for item in items {
        let url = &mut item.podcast_episode.local_url;
        let lower = url.to_ascii_lowercase();
        if url.is_empty() || lower.starts_with("http://") || lower.starts_with("https://") {
            continue;
        }
        *url = format!("{base}{}", url.trim_start_matches('/'));
    }
}

fn server_url(state: &AppState, headers: &HeaderMap) -> String {
    resolve_server_url_from_headers(headers, state.environment.sub_directory.as_deref())
}

/// A smart playlist's episodes are picked by its rules each time it is read.
fn with_smart_items(
    state: &AppState,
    requester: &Principal,
    api_key: Option<&str>,
    server_url: &str,
    mut playlist: PlaylistDto,
) -> Result<PlaylistDto, CustomError> {
    if let Some(rules) = &playlist.rules {
        playlist.items = smart_playlist_items(state, requester, api_key, rules)?;
    }
    absolutize_urls(&mut playlist.items, server_url);
    Ok(playlist)
}

#[utoipa::path(
post,
path="/playlist",
responses(
(status = 200, description = "Adds a new playlist for the user",body= PlaylistDto)),
tag="playlist"
)]
pub async fn add_playlist(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
    Json(playlist): Json<PlaylistDtoPost>,
) -> Result<Json<PlaylistDto>, CustomError> {
    let created = playlist::add_playlist(
        state.playlist_service.as_ref(),
        requester.clone(),
        api_key.as_deref(),
        playlist,
    )?;
    with_smart_items(
        &state,
        &requester,
        api_key.as_deref(),
        &server_url(&state, &headers),
        created,
    )
    .map(Json)
}

#[utoipa::path(
put,
path="/playlist/{playlist_id}",
responses(
(status = 200, description = "Updates a playlist of the user",body= PlaylistDto)),
tag="playlist"
)]
pub async fn update_playlist(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    Path(playlist_id): Path<String>,
    headers: HeaderMap,
    Json(playlist): Json<PlaylistDtoPost>,
) -> Result<Json<PlaylistDto>, CustomError> {
    let updated = playlist::update_playlist(
        state.playlist_service.as_ref(),
        requester.clone(),
        api_key.as_deref(),
        playlist_id,
        playlist,
    )?;
    with_smart_items(
        &state,
        &requester,
        api_key.as_deref(),
        &server_url(&state, &headers),
        updated,
    )
    .map(Json)
}

#[utoipa::path(
get,
path="/playlist",
responses(
(status = 200, description = "Gets all playlists of the user", body=Vec<PlaylistDto>)),
tag="playlist"
)]
pub async fn get_all_playlists(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
) -> Result<Json<Vec<PlaylistDto>>, CustomError> {
    let base = server_url(&state, &headers);
    playlist::get_all_playlists(
        state.playlist_service.as_ref(),
        requester.clone(),
        api_key.as_deref(),
    )?
    .into_iter()
    .map(|playlist| with_smart_items(&state, &requester, api_key.as_deref(), &base, playlist))
    .collect::<Result<Vec<_>, _>>()
    .map(Json)
}

#[utoipa::path(
get,
path="/playlist/{playlist_id}",
responses(
(status = 200, description = "Gets a specific playlist of a user", body = PlaylistDto)),
tag="playlist"
)]
pub async fn get_playlist_by_id(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    Path(playlist_id): Path<String>,
    headers: HeaderMap,
) -> Result<Json<PlaylistDto>, CustomError> {
    let found = playlist::get_playlist_by_id(
        state.playlist_service.as_ref(),
        requester.clone(),
        api_key.as_deref(),
        playlist_id,
    )?;
    with_smart_items(
        &state,
        &requester,
        api_key.as_deref(),
        &server_url(&state, &headers),
        found,
    )
    .map(Json)
}

#[utoipa::path(
post,
path="/playlist/preview",
request_body = SmartPlaylistRules,
responses(
(status = 200, description = "The episodes these smart playlist rules would pick right now", body = Vec<PodcastEpisodeWithHistory>)),
tag="playlist"
)]
pub async fn preview_smart_playlist(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
    Json(rules): Json<SmartPlaylistRules>,
) -> Result<Json<Vec<PodcastEpisodeWithHistory>>, CustomError> {
    let mut items = smart_playlist_items(&state, &requester, api_key.as_deref(), &rules)?;
    absolutize_urls(&mut items, &server_url(&state, &headers));
    Ok(Json(items))
}

#[utoipa::path(
delete,
path="/playlist/{playlist_id}",
responses(
(status = 200, description = "Deletes a specific playlist of a user")),
tag="playlist"
)]
pub async fn delete_playlist_by_id(
    State(state): State<AppState>,
    requester: Extension<Principal>,
    Path(playlist_id): Path<String>,
) -> Result<StatusCode, CustomError> {
    playlist::delete_playlist_by_id(
        state.playlist_service.as_ref(),
        requester.id.into(),
        playlist_id,
    )?;
    Ok(StatusCode::OK)
}

#[utoipa::path(
delete,
path="/playlist/{playlist_id}/episode/{episode_id}",
responses(
(status = 200, description = "Deletes a specific playlist item of a user")),
tag="playlist"
)]
pub async fn delete_playlist_item(
    State(state): State<AppState>,
    requester: Extension<Principal>,
    Path(path): Path<(String, String)>,
) -> Result<StatusCode, CustomError> {
    let episode_uuid = resolve_episode_uuid(&state.episodes, &path.1)?;
    playlist::delete_playlist_item(
        state.playlist_service.as_ref(),
        requester.id.into(),
        path.0,
        episode_uuid,
    )?;
    Ok(StatusCode::OK)
}

pub fn get_playlist_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_all_playlists))
        .routes(routes!(add_playlist))
        .routes(routes!(get_playlist_by_id))
        .routes(routes!(update_playlist))
        .routes(routes!(delete_playlist_by_id))
        .routes(routes!(delete_playlist_item))
        .routes(routes!(preview_smart_playlist))
}

#[cfg(test)]
mod tests {
    use crate::app_state::AppState;
    use crate::auth_middleware::FeedApiKey;
    use crate::controllers::playlist_controller::PlaylistDtoPost;
    use crate::episodes::PodcastEpisodeEntity as PodcastEpisode;
    use crate::test_support::tests::handle_test_startup;
    use crate::test_support::tests::test_connection as get_connection;
    use crate::test_utils::test_builder::user_test_builder::tests::UserTestDataBuilder;
    use axum::extract::{Path, State};
    use axum::{Extension, Json};
    use common_infrastructure::error::CustomErrorInner;
    use diesel::ExpressionMethods;
    use diesel::QueryDsl;
    use diesel::RunQueryDsl;
    use diesel::dsl::count_star;
    use podfetch_identity::api::Principal;
    use podfetch_identity::domain::user::User;
    use podfetch_persistence::schema::playlist_items::dsl as pli_dsl;
    use podfetch_persistence::schema::podcast_episodes::dsl as pe_dsl;
    use serde_json::json;
    use uuid::Uuid;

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
                pe_dsl::description.eq("playlist test".to_string()),
                pe_dsl::guid.eq(guid.to_string()),
                pe_dsl::episode_numbering_processed.eq(false),
            ))
            .execute(&mut get_connection())
            .unwrap();
        crate::test_support::tests::episode_by_feed_id(episode_id)
    }

    fn build_other_user() -> User {
        let mut user = UserTestDataBuilder::new().build();
        user.id = Uuid::from_u128(999_999);
        user
    }

    fn unique_name(prefix: &str) -> String {
        format!("{prefix}-{}", Uuid::new_v4())
    }

    fn app_state() -> AppState {
        crate::test_support::tests::app_state()
    }

    fn assert_client_error_status(status: u16) {
        assert!(
            (400..500).contains(&status),
            "expected 4xx status, got {status}"
        );
    }

    #[tokio::test]
    async fn test_playlist_lifecycle_with_empty_items() {
        let server = handle_test_startup().await;
        let playlist_name = unique_name("Morning Playlist");
        let updated_playlist_name = unique_name("Updated Playlist");

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let created = create_response.json::<serde_json::Value>();
        let playlist_id = created["id"].as_str().unwrap().to_string();
        assert_eq!(created["name"], json!(playlist_name.clone()));

        let list_response = server.test_server.get("/api/v1/playlist").await;
        assert_eq!(list_response.status_code(), 200);
        let playlists = list_response.json::<serde_json::Value>();
        assert!(
            playlists
                .as_array()
                .unwrap()
                .iter()
                .any(|p| p["id"] == json!(playlist_id.clone()))
        );

        let get_response = server
            .test_server
            .get(&format!("/api/v1/playlist/{playlist_id}"))
            .await;
        assert_eq!(get_response.status_code(), 200);
        let fetched = get_response.json::<serde_json::Value>();
        assert_eq!(fetched["name"], json!(playlist_name));

        let update_response = server
            .test_server
            .put(&format!("/api/v1/playlist/{playlist_id}"))
            .json(&json!({
                "name": updated_playlist_name,
                "items": []
            }))
            .await;
        assert_eq!(update_response.status_code(), 200);
        let updated = update_response.json::<serde_json::Value>();
        assert_eq!(updated["name"], json!(updated_playlist_name));

        let delete_response = server
            .test_server
            .delete(&format!("/api/v1/playlist/{playlist_id}"))
            .await;
        assert_eq!(delete_response.status_code(), 200);

        let list_after_delete = server.test_server.get("/api/v1/playlist").await;
        assert_eq!(list_after_delete.status_code(), 200);
        assert!(
            !list_after_delete
                .json::<serde_json::Value>()
                .as_array()
                .unwrap()
                .iter()
                .any(|p| p["id"] == json!(playlist_id))
        );
    }

    #[tokio::test]
    async fn test_playlist_endpoints_return_not_found_for_unknown_playlist() {
        let server = handle_test_startup().await;
        let unknown_playlist_id = "playlist-does-not-exist";

        let get_response = server
            .test_server
            .get(&format!("/api/v1/playlist/{unknown_playlist_id}"))
            .await;
        assert_eq!(get_response.status_code(), 404);

        let update_response = server
            .test_server
            .put(&format!("/api/v1/playlist/{unknown_playlist_id}"))
            .json(&json!({
                "name": "Nope",
                "items": []
            }))
            .await;
        assert_eq!(update_response.status_code(), 404);

        let delete_response = server
            .test_server
            .delete(&format!("/api/v1/playlist/{unknown_playlist_id}"))
            .await;
        assert_eq!(delete_response.status_code(), 404);

        let delete_item_response = server
            .test_server
            .delete(&format!("/api/v1/playlist/{unknown_playlist_id}/episode/1"))
            .await;
        assert_eq!(delete_item_response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_update_playlist_returns_forbidden_for_other_user() {
        let server = handle_test_startup().await;
        let playlist_name = unique_name("Owner Playlist");

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let result = super::update_playlist(
            State(app_state()),
            Extension(Principal::from(&build_other_user())),
            Extension(FeedApiKey(None)),
            Path(playlist_id),
            axum::http::HeaderMap::new(),
            Json(PlaylistDtoPost {
                name: "Hacker Rename".to_string(),
                items: vec![],
                rules: None,
            }),
        )
        .await;

        match result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error"),
        }
    }

    #[tokio::test]
    async fn test_delete_playlist_by_id_returns_forbidden_for_other_user() {
        let server = handle_test_startup().await;
        let playlist_name = unique_name("Owner Delete Playlist");

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let result = super::delete_playlist_by_id(
            State(app_state()),
            Extension(Principal::from(&build_other_user())),
            Path(playlist_id),
        )
        .await;

        match result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error"),
        }
    }

    #[tokio::test]
    async fn test_delete_playlist_item_returns_forbidden_for_other_user() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("forbidden-item-podcast-{unique}");
        let playlist_name = unique_name("Owner Item Playlist");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Forbidden Item Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("forbidden-item-episode-{unique}"),
            &format!("forbidden-item-guid-{unique}"),
            "Forbidden Item Episode 1",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": [{"episode": episode.id.clone()}]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let result = super::delete_playlist_item(
            State(app_state()),
            Extension(Principal::from(&build_other_user())),
            Path((playlist_id, episode.id)),
        )
        .await;

        match result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error"),
        }
    }

    #[tokio::test]
    async fn test_delete_playlist_item_endpoint_removes_row() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("playlist-podcast-{unique}");
        let playlist_name = unique_name("Single Item Playlist");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Playlist Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("playlist-episode-{unique}"),
            &format!("playlist-guid-{unique}"),
            "Playlist Episode 1",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": [{"episode": episode.id.clone()}]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let created = create_response.json::<serde_json::Value>();
        let playlist_id = created["id"].as_str().unwrap();

        let rows_before = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id))
            .filter(pli_dsl::episode.eq(episode.id.clone()))
            .select(count_star())
            .get_result::<i64>(&mut get_connection())
            .unwrap();
        assert_eq!(rows_before, 1);

        let delete_item_response = server
            .test_server
            .delete(&format!(
                "/api/v1/playlist/{}/episode/{}",
                playlist_id, episode.id
            ))
            .await;
        assert_eq!(delete_item_response.status_code(), 200);

        let rows_after = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id))
            .filter(pli_dsl::episode.eq(episode.id.clone()))
            .select(count_star())
            .get_result::<i64>(&mut get_connection())
            .unwrap();
        assert_eq!(rows_after, 0);
    }

    #[tokio::test]
    async fn test_add_playlist_with_same_name_returns_existing_playlist() {
        let server = handle_test_startup().await;
        let playlist_name = unique_name("Duplicate Name Playlist");

        let first_create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": []
            }))
            .await;
        assert_eq!(first_create_response.status_code(), 200);
        let first_playlist_id = first_create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let second_create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": []
            }))
            .await;
        assert_eq!(second_create_response.status_code(), 200);
        let second_create_body = second_create_response.json::<serde_json::Value>();
        assert_eq!(second_create_body["id"], json!(first_playlist_id.clone()));

        let list_response = server.test_server.get("/api/v1/playlist").await;
        assert_eq!(list_response.status_code(), 200);
        let playlists = list_response.json::<serde_json::Value>();
        let matching_count = playlists
            .as_array()
            .unwrap()
            .iter()
            .filter(|p| p["id"] == json!(first_playlist_id.clone()))
            .count();
        assert_eq!(matching_count, 1);
    }

    #[tokio::test]
    async fn test_update_playlist_replaces_playlist_items() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("update-items-podcast-{unique}");
        let playlist_name = unique_name("Replace Items Playlist");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Update Items Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();

        let first_episode = insert_episode(
            &podcast.id,
            &format!("update-item-episode-1-{unique}"),
            &format!("update-item-guid-1-{unique}"),
            "Update Item Episode 1",
        );
        let second_episode = insert_episode(
            &podcast.id,
            &format!("update-item-episode-2-{unique}"),
            &format!("update-item-guid-2-{unique}"),
            "Update Item Episode 2",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": [{"episode": first_episode.id.clone()}]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let update_response = server
            .test_server
            .put(&format!("/api/v1/playlist/{playlist_id}"))
            .json(&json!({
                "name": unique_name("Replace Items Playlist Updated"),
                "items": [{"episode": second_episode.id.clone()}]
            }))
            .await;
        assert_eq!(update_response.status_code(), 200);

        let first_episode_rows = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id.clone()))
            .filter(pli_dsl::episode.eq(first_episode.id.clone()))
            .select(count_star())
            .get_result::<i64>(&mut get_connection())
            .unwrap();
        assert_eq!(first_episode_rows, 0);

        let second_episode_rows = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id))
            .filter(pli_dsl::episode.eq(second_episode.id.clone()))
            .select(count_star())
            .get_result::<i64>(&mut get_connection())
            .unwrap();
        assert_eq!(second_episode_rows, 1);
    }

    #[tokio::test]
    async fn test_delete_playlist_item_endpoint_with_unknown_episode_is_noop() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("noop-delete-item-podcast-{unique}");
        let playlist_name = unique_name("Noop Delete Item Playlist");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Noop Delete Item Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("noop-delete-item-episode-{unique}"),
            &format!("noop-delete-item-guid-{unique}"),
            "Noop Delete Item Episode",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": [{"episode": episode.id.clone()}]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let delete_missing_item_response = server
            .test_server
            .delete(&format!(
                "/api/v1/playlist/{}/episode/{}",
                playlist_id,
                Uuid::new_v4()
            ))
            .await;
        assert_eq!(delete_missing_item_response.status_code(), 200);

        let rows_after = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id))
            .filter(pli_dsl::episode.eq(episode.id.clone()))
            .select(count_star())
            .get_result::<i64>(&mut get_connection())
            .unwrap();
        assert_eq!(rows_after, 1);
    }

    #[tokio::test]
    async fn test_add_playlist_with_item_returns_item_in_response() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("add-item-playlist-podcast-{unique}");
        let playlist_name = unique_name("Add Item Response Playlist");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Add Item Response Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("add-item-response-episode-{unique}"),
            &format!("add-item-response-guid-{unique}"),
            "Add Item Response Episode",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": [{"episode": episode.id.clone()}]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let created = create_response.json::<serde_json::Value>();
        let playlist_id = created["id"].as_str().unwrap();

        let inserted_rows = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id))
            .filter(pli_dsl::episode.eq(episode.id.clone()))
            .select(count_star())
            .get_result::<i64>(&mut get_connection())
            .unwrap();
        assert_eq!(inserted_rows, 1);
    }

    #[tokio::test]
    async fn test_get_playlist_by_id_returns_not_found_for_other_user() {
        let server = handle_test_startup().await;
        let playlist_name = unique_name("Owner Get Playlist");

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": playlist_name,
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let result = super::get_playlist_by_id(
            State(app_state()),
            Extension(Principal::from(&build_other_user())),
            Extension(FeedApiKey(None)),
            Path(playlist_id),
            axum::http::HeaderMap::new(),
        )
        .await;

        match result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::NotFound(_))),
            Ok(_) => panic!("expected not found error"),
        }
    }

    #[tokio::test]
    async fn test_get_all_playlists_returns_empty_for_user_without_playlists() {
        let _server = handle_test_startup().await;

        let result = super::get_all_playlists(
            State(app_state()),
            Extension(Principal::from(&build_other_user())),
            Extension(FeedApiKey(None)),
            axum::http::HeaderMap::new(),
        )
        .await;
        match result {
            Ok(Json(playlists)) => assert!(playlists.is_empty()),
            Err(err) => panic!("expected empty result, got error: {err}"),
        }
    }

    #[tokio::test]
    async fn test_add_playlist_endpoint_rejects_invalid_payload() {
        let server = handle_test_startup().await;

        let missing_name_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "items": []
            }))
            .await;
        assert_client_error_status(missing_name_response.status_code().as_u16());

        let wrong_item_type_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Invalid Payload Playlist"),
                "items": [{"episode": "not-a-number"}]
            }))
            .await;
        assert_client_error_status(wrong_item_type_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_update_playlist_endpoint_rejects_invalid_payload() {
        let server = handle_test_startup().await;

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Update Invalid Payload Playlist"),
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let update_response = server
            .test_server
            .put(&format!("/api/v1/playlist/{playlist_id}"))
            .json(&json!({
                "name": 123,
                "items": []
            }))
            .await;
        assert_client_error_status(update_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_delete_playlist_item_endpoint_rejects_non_numeric_episode_id() {
        let server = handle_test_startup().await;

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Bad Episode Path Playlist"),
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let delete_response = server
            .test_server
            .delete(&format!(
                "/api/v1/playlist/{playlist_id}/episode/not-a-number"
            ))
            .await;
        assert_client_error_status(delete_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_add_playlist_persists_item_positions_in_order() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("playlist-order-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Playlist Order Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let first_episode = insert_episode(
            &podcast.id,
            &format!("playlist-order-episode-1-{unique}"),
            &format!("playlist-order-guid-1-{unique}"),
            "Playlist Order Episode 1",
        );
        let second_episode = insert_episode(
            &podcast.id,
            &format!("playlist-order-episode-2-{unique}"),
            &format!("playlist-order-guid-2-{unique}"),
            "Playlist Order Episode 2",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Ordered Playlist"),
                "items": [
                    {"episode": second_episode.id.clone()},
                    {"episode": first_episode.id.clone()}
                ]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let persisted_items = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id))
            .order(pli_dsl::position.asc())
            .select((pli_dsl::episode, pli_dsl::position))
            .load::<(String, i32)>(&mut get_connection())
            .unwrap();

        assert_eq!(persisted_items.len(), 2);
        assert_eq!(persisted_items[0], (second_episode.id, 0));
        assert_eq!(persisted_items[1], (first_episode.id, 1));
    }

    #[tokio::test]
    async fn test_playlist_endpoints_return_client_error_for_wrong_http_methods() {
        let server = handle_test_startup().await;

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Method Mismatch Playlist"),
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let post_on_id_response = server
            .test_server
            .post(&format!("/api/v1/playlist/{playlist_id}"))
            .json(&json!({"name": "noop", "items": []}))
            .await;
        assert_client_error_status(post_on_id_response.status_code().as_u16());

        let get_delete_item_route_response = server
            .test_server
            .get(&format!("/api/v1/playlist/{playlist_id}/episode/1"))
            .await;
        assert_client_error_status(get_delete_item_route_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_delete_playlist_item_endpoint_rejects_episode_id_overflow() {
        let server = handle_test_startup().await;

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Overflow Episode Path Playlist"),
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let response = server
            .test_server
            .delete(&format!(
                "/api/v1/playlist/{playlist_id}/episode/2147483648"
            ))
            .await;
        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_get_playlist_by_id_returns_not_found_after_playlist_deletion() {
        let server = handle_test_startup().await;

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Delete Then Get Playlist"),
                "items": []
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let delete_response = server
            .test_server
            .delete(&format!("/api/v1/playlist/{playlist_id}"))
            .await;
        assert_eq!(delete_response.status_code(), 200);

        let get_response = server
            .test_server
            .get(&format!("/api/v1/playlist/{playlist_id}"))
            .await;
        assert_eq!(get_response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_delete_playlist_item_returns_not_found_after_playlist_deletion() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("delete-item-after-delete-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Delete Item After Delete Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("delete-item-after-delete-episode-{unique}"),
            &format!("delete-item-after-delete-guid-{unique}"),
            "Delete Item After Delete Episode",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Delete Item After Delete Playlist"),
                "items": [{"episode": episode.id.clone()}]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let delete_playlist_response = server
            .test_server
            .delete(&format!("/api/v1/playlist/{playlist_id}"))
            .await;
        assert_eq!(delete_playlist_response.status_code(), 200);

        let delete_item_response = server
            .test_server
            .delete(&format!(
                "/api/v1/playlist/{}/episode/{}",
                playlist_id, episode.id
            ))
            .await;
        assert_eq!(delete_item_response.status_code(), 404);
    }

    #[tokio::test]
    async fn test_delete_playlist_item_endpoint_is_idempotent_for_same_episode() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("idempotent-delete-item-podcast-{unique}");

        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Idempotent Delete Item Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("idempotent-delete-item-episode-{unique}"),
            &format!("idempotent-delete-item-guid-{unique}"),
            "Idempotent Delete Item Episode",
        );

        let create_response = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Idempotent Delete Item Playlist"),
                "items": [{"episode": episode.id.clone()}]
            }))
            .await;
        assert_eq!(create_response.status_code(), 200);
        let playlist_id = create_response.json::<serde_json::Value>()["id"]
            .as_str()
            .unwrap()
            .to_string();

        let first_delete = server
            .test_server
            .delete(&format!(
                "/api/v1/playlist/{}/episode/{}",
                playlist_id, episode.id
            ))
            .await;
        assert_eq!(first_delete.status_code(), 200);

        let second_delete = server
            .test_server
            .delete(&format!(
                "/api/v1/playlist/{}/episode/{}",
                playlist_id, episode.id
            ))
            .await;
        assert_eq!(second_delete.status_code(), 200);

        let rows_after = pli_dsl::playlist_items
            .filter(pli_dsl::playlist_id.eq(playlist_id))
            .filter(pli_dsl::episode.eq(episode.id.clone()))
            .select(count_star())
            .get_result::<i64>(&mut get_connection())
            .unwrap();
        assert_eq!(rows_after, 0);
    }

    fn insert_timed_episode(
        podcast_id: &str,
        key: &str,
        minutes: i32,
        date: &str,
    ) -> PodcastEpisode {
        diesel::insert_into(pe_dsl::podcast_episodes)
            .values((
                pe_dsl::id.eq(podfetch_domain::ids::new_id().to_string()),
                pe_dsl::podcast_id.eq(podcast_id.to_string()),
                pe_dsl::episode_id.eq(key.to_string()),
                pe_dsl::name.eq(key.to_string()),
                pe_dsl::url.eq(format!("https://example.com/{key}.mp3")),
                pe_dsl::date_of_recording.eq(date.to_string()),
                pe_dsl::image_url.eq("http://localhost:8080/ui/default.jpg".to_string()),
                pe_dsl::total_time.eq(minutes * 60),
                pe_dsl::description.eq("smart playlist test".to_string()),
                pe_dsl::guid.eq(format!("guid-{key}")),
                pe_dsl::episode_numbering_processed.eq(false),
            ))
            .execute(&mut get_connection())
            .unwrap();
        crate::test_support::tests::episode_by_feed_id(key)
    }

    #[tokio::test]
    async fn smart_playlist_picks_unheard_short_episodes_of_tagged_podcasts() {
        let server = handle_test_startup().await;
        let unique = Uuid::new_v4().simple().to_string();
        let add_podcast = |name: &str| {
            let slug = format!("{name}-{unique}");
            app_state()
                .podcasts
                .add_podcast_to_database(
                    &slug,
                    &slug,
                    &format!("https://example.com/{slug}.xml"),
                    "http://localhost:8080/ui/default.jpg",
                    &slug,
                )
                .unwrap()
        };
        let tech = add_podcast("tech");
        let other = add_podcast("other");
        let key = |name: &str| format!("{name}-{unique}");
        let short_new =
            insert_timed_episode(&tech.id, &key("short-new"), 20, "2026-12-09T08:00:00Z");
        let short_old =
            insert_timed_episode(&tech.id, &key("short-old"), 10, "2026-12-01T08:00:00Z");
        insert_timed_episode(&tech.id, &key("long"), 45, "2026-12-08T08:00:00Z");
        let heard = insert_timed_episode(&tech.id, &key("heard"), 15, "2026-12-07T08:00:00Z");
        insert_timed_episode(&other.id, &key("untagged"), 5, "2026-12-09T09:00:00Z");

        let tag = server
            .test_server
            .post("/api/v1/tags")
            .json(&json!({"name": format!("Tech {unique}"), "color": "Blue"}))
            .await
            .json::<serde_json::Value>();
        let tag_id = tag["id"].as_str().unwrap();
        let tagged = server
            .test_server
            .post(&format!("/api/v1/tags/{tag_id}/{}", tech.id))
            .await;
        assert_eq!(tagged.status_code(), 200);
        let listened = server
            .test_server
            .post("/api/v1/podcasts/episode")
            .json(&json!({"podcastEpisodeId": heard.episode_id, "time": 60}))
            .await;
        assert_eq!(listened.status_code(), 200);

        let created = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Short tech"),
                "items": [],
                "rules": {"tagIds": [tag_id], "unplayedOnly": true, "maxMinutes": 30}
            }))
            .await;
        assert_eq!(created.status_code(), 200);
        let created = created.json::<serde_json::Value>();
        let names = |playlist: &serde_json::Value| -> Vec<String> {
            playlist["items"]
                .as_array()
                .unwrap()
                .iter()
                .map(|item| item["podcastEpisode"]["name"].as_str().unwrap().to_string())
                .collect()
        };
        assert_eq!(names(&created), vec![key("short-new"), key("short-old")]);
        // The editor's preview picks the same.
        let preview = server
            .test_server
            .post("/api/v1/playlist/preview")
            .json(&json!({"tagIds": [tag_id], "unplayedOnly": true, "maxMinutes": 30}))
            .await
            .json::<serde_json::Value>();
        assert_eq!(names(&json!({ "items": preview })), names(&created));
        assert_eq!(created["rules"]["maxMinutes"], json!(30));

        // Read again it picks anew: shortest first now, after a change of order.
        let id = created["id"].as_str().unwrap();
        let updated = server
            .test_server
            .put(&format!("/api/v1/playlist/{id}"))
            .json(&json!({
                "name": "Short tech",
                "items": [{"episode": short_new.id}],
                "rules": {"tagIds": [tag_id], "unplayedOnly": true, "maxMinutes": 30, "sort": "shortest"}
            }))
            .await
            .json::<serde_json::Value>();
        assert_eq!(names(&updated), vec![key("short-old"), key("short-new")]);
        let fetched = server
            .test_server
            .get(&format!("/api/v1/playlist/{id}"))
            .await
            .json::<serde_json::Value>();
        assert_eq!(names(&fetched), names(&updated));

        // Removing a single episode makes no sense for a smart playlist.
        let removed = server
            .test_server
            .delete(&format!("/api/v1/playlist/{id}/episode/{}", short_old.id))
            .await;
        assert_eq!(removed.status_code(), 400);

        // Without rules it is an ordinary playlist again, with its fixed list.
        let plain = server
            .test_server
            .put(&format!("/api/v1/playlist/{id}"))
            .json(&json!({"name": "Plain", "items": [{"episode": short_new.id}]}))
            .await
            .json::<serde_json::Value>();
        assert_eq!(names(&plain), vec![key("short-new")]);
        assert!(plain.get("rules").is_none());
    }

    /// A downloaded episode in a playlist gets an absolute URL; a relative one
    /// resolves against /ui/playlist/... in the browser and loads the UI.
    #[tokio::test]
    async fn test_playlist_episode_urls_are_absolute() {
        let mut server = handle_test_startup().await;
        let unique = Uuid::new_v4().to_string();
        let podcast_slug = format!("absolute-url-podcast-{unique}");
        let podcast = app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Absolute Url Podcast {unique}"),
                &podcast_slug,
                &format!("https://example.com/{podcast_slug}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &podcast_slug,
            )
            .unwrap();
        let episode = insert_episode(
            &podcast.id,
            &format!("absolute-url-episode-{unique}"),
            &format!("absolute-url-guid-{unique}"),
            "Absolute Url Episode",
        );
        crate::test_support::tests::change_episode_files(&episode, |e| {
            e.download_location = Some("Local".to_string());
            e.download_time = Some(chrono::Utc::now().naive_utc());
            e.file_episode_path = Some(format!("podcasts/{podcast_slug}/podcast.mp3"));
        });
        server
            .test_server
            .add_header("x-forwarded-host", "podfetch.example.com");
        server.test_server.add_header("x-forwarded-proto", "https");
        let expected = format!("https://podfetch.example.com/podcasts/{podcast_slug}/podcast.mp3");

        let created = server
            .test_server
            .post("/api/v1/playlist")
            .json(&json!({
                "name": unique_name("Absolute Url Playlist"),
                "items": [{"episode": episode.id.clone()}]
            }))
            .await
            .json::<serde_json::Value>();
        let playlist_id = created["id"].as_str().unwrap().to_string();
        let fetched = server
            .test_server
            .get(&format!("/api/v1/playlist/{playlist_id}"))
            .await
            .json::<serde_json::Value>();
        let without_key =
            |url: &serde_json::Value| url.as_str().unwrap().split('?').next().unwrap().to_string();
        assert_eq!(
            without_key(&fetched["items"][0]["podcastEpisode"]["local_url"]),
            expected
        );

        let preview = server
            .test_server
            .post("/api/v1/playlist/preview")
            .json(&json!({ "podcastIds": [podcast.id.clone()], "downloadedOnly": true }))
            .await
            .json::<serde_json::Value>();
        assert_eq!(
            without_key(&preview[0]["podcastEpisode"]["local_url"]),
            expected
        );
    }
}
