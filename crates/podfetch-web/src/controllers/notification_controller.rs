use crate::app_state::AppState;
use axum::Json;
use axum::extract::State;
use common_infrastructure::error::CustomError;
use podfetch_notifications::dto::{self as notification, Notification, NotificationId};
use reqwest::StatusCode;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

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
(status = 200, description = "Dismisses all unread notifications at once")),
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
    use serial_test::serial;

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
    #[serial]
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
    #[serial]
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
    #[serial]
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
    #[serial]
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
    #[serial]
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
    #[serial]
    async fn test_get_unread_notifications_filters_out_dismissed_items() {
        let test_server = handle_test_startup().await;

        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "should-be-returned".to_string(),
            created_at: "2026-03-14 10:00:00".to_string(),
            status: "unread".to_string(),
        })
        .unwrap();
        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "should-be-filtered".to_string(),
            created_at: "2026-03-14 11:00:00".to_string(),
            status: "dismissed".to_string(),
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
    #[serial]
    async fn test_get_unread_notifications_orders_by_created_at_desc() {
        let test_server = handle_test_startup().await;

        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "older-message".to_string(),
            created_at: "2026-03-14 08:00:00".to_string(),
            status: "unread".to_string(),
        })
        .unwrap();
        insert_notification(Notification {
            id: String::new(),
            type_of_message: "Download".to_string(),
            message: "newer-message".to_string(),
            created_at: "2026-03-14 12:00:00".to_string(),
            status: "unread".to_string(),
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
    #[serial]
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
    #[serial]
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
    #[serial]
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
    #[serial]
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
    #[serial]
    async fn test_dismiss_notification_endpoint_rejects_missing_body() {
        let test_server = handle_test_startup().await;

        let response = test_server
            .test_server
            .put("/api/v1/notifications/dismiss")
            .await;
        assert_client_error_status(response.status_code().as_u16());
    }

    #[tokio::test]
    #[serial]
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
    #[serial]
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
}
