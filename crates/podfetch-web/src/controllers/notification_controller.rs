use crate::app_state::AppState;
use crate::auth_middleware::FeedApiKey;
use crate::podcast_episode_dto::PodcastEpisodeDto;
use axum::extract::State;
use axum::{Extension, Json, http};
use common_infrastructure::error::CustomError;
use podfetch_notifications::dto::{self as notification, Notification, NotificationId};
use reqwest::StatusCode;
use serde::Serialize;
use std::collections::HashMap;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

/// A notification with what it is about, as the list shows it.
#[derive(Serialize, ToSchema, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NotificationView {
    pub id: String,
    pub type_of_message: String,
    /// The episode's name (for older failed downloads: name and reason).
    pub message: String,
    /// E.g. why a download failed.
    pub detail: Option<String>,
    pub created_at: String,
    /// "unread" or "read".
    pub status: String,
    pub podcast_id: Option<String>,
    pub podcast_name: Option<String>,
    pub podcast_image_url: Option<String>,
    /// The episode, to open or play it; none when it is gone or unknown.
    pub episode: Option<PodcastEpisodeDto>,
}

#[utoipa::path(
get,
path="/notifications",
responses(
(status = 200, description = "The newest notifications that aren't dismissed, read or not, newest first, with their episode and podcast.", body = Vec<NotificationView>)),
tag="notifications"
)]
pub async fn get_notifications(
    State(state): State<AppState>,
    headers: http::HeaderMap,
    Extension(api_key): Extension<FeedApiKey>,
) -> Result<Json<Vec<NotificationView>>, CustomError> {
    let server_url = crate::url_rewriting::resolve_server_url_from_headers(
        &headers,
        state.environment.sub_directory.as_deref(),
    );
    let mut podcasts = HashMap::new();
    let views = state
        .notification_service
        .get_recent_notifications()?
        .into_iter()
        .map(|notification| {
            let episode = notification
                .episode_id
                .as_deref()
                .and_then(|id| Uuid::parse_str(id).ok())
                .and_then(|id| {
                    state
                        .episodes
                        .get_podcast_episode_by_internal_id(id)
                        .ok()
                        .flatten()
                })
                .map(|episode| {
                    PodcastEpisodeDto::from_episode_with_user(
                        &state.urls,
                        episode,
                        api_key.as_deref(),
                        None,
                        &server_url,
                    )
                });
            // A podcast is looked up once, however many notifications it has.
            let podcast = notification
                .podcast_id
                .as_deref()
                .and_then(|id| Uuid::parse_str(id).ok())
                .and_then(|id| {
                    podcasts
                        .entry(id)
                        .or_insert_with(|| state.podcasts.get_podcast(id).ok())
                        .clone()
                });
            NotificationView {
                id: notification.id,
                type_of_message: notification.type_of_message,
                message: notification.message,
                detail: notification.detail,
                created_at: notification.created_at,
                status: notification.status,
                podcast_id: notification.podcast_id,
                podcast_name: podcast.as_ref().map(|p| p.name.clone()),
                podcast_image_url: podcast.map(|p| {
                    crate::podcast::map_podcast_with_context_to_dto(
                        &state.urls,
                        p.into(),
                        None,
                        vec![],
                        api_key.as_deref(),
                        &server_url,
                    )
                    .image_url
                }),
                episode,
            }
        })
        .collect();
    Ok(Json(views))
}

#[utoipa::path(
put,
path="/notifications/read-all",
responses(
(status = 200, description = "Marks every unread notification read; they stay in the list.")),
tag="notifications"
)]
pub async fn mark_all_notifications_read(
    State(state): State<AppState>,
) -> Result<StatusCode, CustomError> {
    state.notification_service.mark_all_read()?;
    Ok(StatusCode::OK)
}

#[utoipa::path(
get,
path="/notifications/unread",
responses(
(status = 200, description = "Gets all unread notifications.",body= Vec<Notification>)),
tag="notifications"
)]
pub async fn get_unread_notifications(
    State(state): State<AppState>,
) -> Result<Json<Vec<Notification>>, CustomError> {
    notification::get_unread_notifications(state.notification_service.as_ref()).map(Json)
}

#[utoipa::path(
put,
path="/notifications/dismiss",
responses(
(status = 200, description = "Dismisses a notification")),
tag="notifications"
)]
pub async fn dismiss_notifications(
    State(state): State<AppState>,
    Json(id): Json<NotificationId>,
) -> Result<StatusCode, CustomError> {
    let notification_uuid = uuid::Uuid::parse_str(&id.id).map_err(|_| {
        CustomError::from(common_infrastructure::error::CustomErrorInner::BadRequest(
            "notification id must be a valid id".to_string(),
            common_infrastructure::error::ErrorSeverity::Warning,
        ))
    })?;
    notification::dismiss_notification(state.notification_service.as_ref(), notification_uuid)?;
    Ok(StatusCode::OK)
}

#[utoipa::path(
put,
path="/notifications/dismiss-all",
responses(
(status = 200, description = "Dismisses all notifications in the list at once, read or not")),
tag="notifications"
)]
pub async fn dismiss_all_notifications(
    State(state): State<AppState>,
) -> Result<StatusCode, CustomError> {
    use podfetch_notifications::dto::NotificationApplicationService;
    let dismissed = state.notification_service.dismiss_all_notifications()?;
    tracing::info!("Dismissed {dismissed} notifications");
    Ok(StatusCode::OK)
}

pub fn get_notification_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_notifications))
        .routes(routes!(mark_all_notifications_read))
        .routes(routes!(get_unread_notifications))
        .routes(routes!(dismiss_notifications))
        .routes(routes!(dismiss_all_notifications))
}

#[cfg(test)]
mod tests {
    use crate::test_support::tests::handle_test_startup;
    use crate::test_utils::test_builder::notification_test_builder::tests::NotificationTestDataBuilder;
    use podfetch_notifications::domain::NotificationRepository;
    use podfetch_notifications::dto::Notification;
    use podfetch_notifications::persistence::NotificationRepositoryImpl;
    use serde_json::json;

    /// Stores a notification as it is, bypassing the event handlers.
    fn insert_notification(
        notification: Notification,
    ) -> Result<
        podfetch_notifications::domain::Notification,
        common_infrastructure::error::CustomError,
    > {
        NotificationRepositoryImpl::new(crate::test_support::tests::test_database())
            .create(notification.into())
    }

    fn assert_client_error_status(status: u16) {
        assert!(
            (400..500).contains(&status),
            "expected 4xx status, got {status}"
        );
    }

    #[tokio::test]
    async fn test_get_unread_notifications() {
        // given
        let test_server = handle_test_startup().await;

        // when
        let response = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await;

        // then
        assert!(response.status_code().is_success());
        assert_eq!(response.json::<Vec<Notification>>().len(), 0);
    }

    #[tokio::test]
    async fn test_get_dismiss_notifications() {
        let test_server = handle_test_startup().await;
        // given
        let notification = NotificationTestDataBuilder::new().build();
        insert_notification(notification.into()).unwrap();

        // when
        let response = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await;

        // then
        assert!(response.status_code().is_success());
        assert_eq!(response.json::<Vec<Notification>>().len(), 1);
    }

    #[tokio::test]
    async fn test_dismiss_notification_endpoint_marks_notification_as_dismissed() {
        let test_server = handle_test_startup().await;

        let notification = NotificationTestDataBuilder::new().build();
        insert_notification(notification.into()).unwrap();

        let before = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await;
        assert!(before.status_code().is_success());
        let unread_before = before.json::<Vec<Notification>>();
        assert_eq!(unread_before.len(), 1);
        let notification_id = unread_before[0].id.clone();

        let dismiss_response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "id": notification_id }))
            .await;
        assert_eq!(dismiss_response.status_code(), 200);

        let after = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await;
        assert!(after.status_code().is_success());
        assert_eq!(after.json::<Vec<Notification>>().len(), 0);
    }

    #[tokio::test]
    async fn test_dismiss_notification_endpoint_with_unknown_id_is_noop() {
        let test_server = handle_test_startup().await;

        let notification = NotificationTestDataBuilder::new().build();
        insert_notification(notification.into()).unwrap();

        let dismiss_response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "id": uuid::Uuid::new_v4().to_string() }))
            .await;
        assert_eq!(dismiss_response.status_code(), 200);

        let after = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await;
        assert!(after.status_code().is_success());
        assert_eq!(after.json::<Vec<Notification>>().len(), 1);
    }

    #[tokio::test]
    async fn test_dismiss_notification_endpoint_rejects_invalid_payload() {
        let test_server = handle_test_startup().await;

        let wrong_type_response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "id": "not-a-number" }))
            .await;
        assert_client_error_status(wrong_type_response.status_code().as_u16());

        let missing_id_response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "otherField": 1 }))
            .await;
        assert_client_error_status(missing_id_response.status_code().as_u16());

        let null_payload_response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!(null))
            .await;
        assert_client_error_status(null_payload_response.status_code().as_u16());

        let array_payload_response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!([1, 2, 3]))
            .await;
        assert_client_error_status(array_payload_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_get_unread_notifications_filters_out_dismissed_items() {
        let test_server = handle_test_startup().await;

        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "should-be-returned".to_string(),
            created_at: "2026-03-14 10:00:00".to_string(),
            status: "unread".to_string(),
            episode_id: None,
            podcast_id: None,
            detail: None,
        })
        .unwrap();
        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "should-be-filtered".to_string(),
            created_at: "2026-03-14 11:00:00".to_string(),
            status: "dismissed".to_string(),
            episode_id: None,
            podcast_id: None,
            detail: None,
        })
        .unwrap();

        let response = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await;
        assert_eq!(response.status_code(), 200);

        let unread = response.json::<Vec<Notification>>();
        assert_eq!(unread.len(), 1);
        assert_eq!(unread[0].message, "should-be-returned");
    }

    #[tokio::test]
    async fn test_get_unread_notifications_orders_by_created_at_desc() {
        let test_server = handle_test_startup().await;

        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "older-message".to_string(),
            created_at: "2026-03-14 08:00:00".to_string(),
            status: "unread".to_string(),
            episode_id: None,
            podcast_id: None,
            detail: None,
        })
        .unwrap();
        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "newer-message".to_string(),
            created_at: "2026-03-14 12:00:00".to_string(),
            status: "unread".to_string(),
            episode_id: None,
            podcast_id: None,
            detail: None,
        })
        .unwrap();

        let response = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await;
        assert_eq!(response.status_code(), 200);

        let unread = response.json::<Vec<Notification>>();
        assert_eq!(unread.len(), 2);
        assert_eq!(unread[0].message, "newer-message");
        assert_eq!(unread[1].message, "older-message");
    }

    #[tokio::test]
    async fn test_dismiss_notification_endpoint_is_idempotent() {
        let test_server = handle_test_startup().await;

        insert_notification(NotificationTestDataBuilder::new().build().into()).unwrap();

        let unread_before = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await
            .json::<Vec<Notification>>();
        assert_eq!(unread_before.len(), 1);
        let notification_id = unread_before[0].id.clone();

        let first_dismiss = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "id": notification_id }))
            .await;
        assert_eq!(first_dismiss.status_code(), 200);

        let second_dismiss = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "id": notification_id }))
            .await;
        assert_eq!(second_dismiss.status_code(), 200);

        let unread_after = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await
            .json::<Vec<Notification>>();
        assert!(unread_after.is_empty());
    }

    #[tokio::test]
    async fn test_notification_endpoints_return_client_error_for_wrong_http_method() {
        let test_server = handle_test_startup().await;

        let unread_with_put = test_server
            .test_server
            .put("/api/v1/notifications/unread")
            .await;
        assert_client_error_status(unread_with_put.status_code().as_u16());

        let dismiss_with_get = test_server
            .test_server
            .get("/api/v1/notifications/dismiss")
            .await;
        assert_client_error_status(dismiss_with_get.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_notification_endpoints_return_client_error_for_additional_wrong_methods() {
        let test_server = handle_test_startup().await;

        let unread_with_post = test_server
            .test_server
            .post("/api/v1/notifications/unread")
            .await;
        assert_client_error_status(unread_with_post.status_code().as_u16());

        let dismiss_with_delete = test_server
            .test_server
            .delete("/api/v1/notifications/dismiss")
            .await;
        assert_client_error_status(dismiss_with_delete.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_notification_endpoints_return_not_found_for_invalid_paths() {
        let test_server = handle_test_startup().await;

        let unknown_route = test_server
            .test_server
            .get("/api/v1/notifications/unknown")
            .await;
        assert_eq!(unknown_route.status_code(), 404);

        let dismiss_with_extra_segment = test_server
            .test_server
            .put("/api/v1/notifications/dismiss/1")
            .await;
        assert_eq!(dismiss_with_extra_segment.status_code(), 404);

        let near_miss_route = test_server
            .test_server
            .get("/api/v1/notification/unread")
            .await;
        assert_eq!(near_miss_route.status_code(), 404);
    }

    #[tokio::test]
    async fn test_dismiss_notification_endpoint_rejects_missing_body() {
        let test_server = handle_test_startup().await;

        let response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .await;
        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_dismiss_notification_with_unknown_uuids_is_noop() {
        let test_server = handle_test_startup().await;

        insert_notification(NotificationTestDataBuilder::new().build().into()).unwrap();

        // Notification ids are pure uuids now; dismissing a valid but unknown uuid is a noop.
        let dismiss_first = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "id": uuid::Uuid::new_v4().to_string() }))
            .await;
        assert_eq!(dismiss_first.status_code(), 200);

        let dismiss_second = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .json(&json!({ "id": uuid::Uuid::new_v4().to_string() }))
            .await;
        assert_eq!(dismiss_second.status_code(), 200);

        let unread_after = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await
            .json::<Vec<Notification>>();
        assert_eq!(unread_after.len(), 1);
    }

    #[tokio::test]
    async fn test_dismiss_all_notifications_with_many_notifications() {
        let test_server = handle_test_startup().await;
        for _ in 0..1500 {
            insert_notification(NotificationTestDataBuilder::new().build().into()).unwrap();
        }

        let response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss-all")
            .await;
        assert!(response.status_code().is_success());

        let unread_after = test_server
            .test_server
            .get("/api/v1/notifications/unread")
            .await
            .json::<Vec<Notification>>();
        assert!(unread_after.is_empty());
    }

    #[tokio::test]
    async fn the_list_shows_read_and_unread_with_their_episode_until_dismissed() {
        use diesel::{ExpressionMethods, RunQueryDsl};
        use podfetch_persistence::schema::podcast_episodes::dsl as pe;

        let test_server = handle_test_startup().await;
        let podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "Linked Podcast",
                "dir-linked",
                "https://example.com/linked.xml",
                "http://localhost:8080/ui/default.jpg",
                "linked",
            )
            .unwrap();
        let episode_id = uuid::Uuid::now_v7().to_string();
        diesel::insert_into(pe::podcast_episodes)
            .values((
                pe::id.eq(episode_id.clone()),
                pe::podcast_id.eq(podcast.id.clone()),
                pe::episode_id.eq("linked-1"),
                pe::name.eq("Linked Episode"),
                pe::url.eq("https://example.com/linked-1.mp3"),
                pe::date_of_recording.eq("2026-03-14T00:00:00Z"),
                pe::image_url.eq("http://localhost:8080/ui/default.jpg"),
                pe::total_time.eq(60),
                pe::description.eq("linked"),
                pe::guid.eq("guid-linked-1"),
                pe::episode_numbering_processed.eq(false),
            ))
            .execute(&mut crate::test_support::tests::test_connection())
            .unwrap();

        let note = |message: &str, created_at: &str, status: &str| Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: message.to_string(),
            created_at: created_at.to_string(),
            status: status.to_string(),
            episode_id: None,
            podcast_id: None,
            detail: None,
        };
        insert_notification(Notification {
            episode_id: Some(episode_id.clone()),
            podcast_id: Some(podcast.id.clone()),
            ..note("Linked Episode", "2026-03-14 12:00:00", "unread")
        })
        .unwrap();
        insert_notification(note("seen", "2026-03-14 11:00:00", "read")).unwrap();
        insert_notification(note("gone", "2026-03-14 10:00:00", "dismissed")).unwrap();

        let list = |server: &axum_test::TestServer| {
            let request = server.get("/api/v1/notifications");
            async move { request.await.json::<serde_json::Value>() }
        };
        let shown = list(&test_server.test_server).await;
        let shown = shown.as_array().unwrap();
        assert_eq!(shown.len(), 2, "{shown:?}");
        assert_eq!(shown[0]["message"], "Linked Episode");
        assert_eq!(shown[0]["status"], "unread");
        assert_eq!(shown[0]["podcastName"], "Linked Podcast");
        assert_eq!(shown[0]["episode"]["id"], episode_id.as_str());
        assert_eq!(shown[0]["episode"]["name"], "Linked Episode");
        assert_eq!(shown[1]["message"], "seen");
        assert!(shown[1]["episode"].is_null());

        // Seen: read, still listed.
        let read = test_server
            .test_server
            .put("/api/v1/notifications/read-all")
            .await;
        assert_eq!(read.status_code(), 200);
        let shown = list(&test_server.test_server).await;
        assert!(
            shown
                .as_array()
                .unwrap()
                .iter()
                .all(|n| n["status"] == "read")
        );
        assert_eq!(shown.as_array().unwrap().len(), 2);

        // Cleared: gone, read or not.
        let cleared = test_server
            .test_server
            .put("/api/v1/notifications/dismiss-all")
            .await;
        assert!(cleared.status_code().is_success());
        assert!(
            list(&test_server.test_server)
                .await
                .as_array()
                .unwrap()
                .is_empty()
        );
    }
}
