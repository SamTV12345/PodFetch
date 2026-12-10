//! Notification channels (ntfy, Gotify, Telegram, webhooks) for the
//! settings page. Admins only: the channels hold tokens.

use crate::app_state::AppState;
use axum::extract::{Path, State};
use axum::{Extension, Json};
use common_infrastructure::error::ErrorSeverity::Warning;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use podfetch_identity::api::Principal;
use podfetch_notifications::channels::{
    ChannelError, NotificationChannelDto, NotificationChannelInput,
};
use reqwest::StatusCode;
use serde::Serialize;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

/// The outcome of a test notification.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ChannelTestResult {
    pub success: bool,
    /// Why it failed, as the channel's server said it.
    pub error: Option<String>,
}

fn require_admin(requester: &Principal) -> Result<(), CustomError> {
    if requester.is_admin() {
        Ok(())
    } else {
        Err(CustomErrorInner::Forbidden(Warning).into())
    }
}

fn parse_id(id: &str) -> Result<Uuid, CustomError> {
    Uuid::parse_str(id).map_err(|_| CustomErrorInner::NotFound(Warning).into())
}

fn map_error(error: ChannelError) -> CustomError {
    match error {
        ChannelError::NotFound => CustomErrorInner::NotFound(Warning).into(),
        ChannelError::Invalid(message) | ChannelError::Send(message) => {
            CustomErrorInner::BadRequest(message, Warning).into()
        }
        ChannelError::Storage(error) => error,
    }
}

#[utoipa::path(
    get,
    path = "/notifications/channels",
    responses((status = 200, description = "All notification channels; secrets are masked", body = Vec<NotificationChannelDto>)),
    tag = "notifications"
)]
pub async fn list_channels(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<Vec<NotificationChannelDto>>, CustomError> {
    require_admin(&requester)?;
    state
        .notification_channels
        .list()
        .map(Json)
        .map_err(map_error)
}

#[utoipa::path(
    post,
    path = "/notifications/channels",
    request_body = NotificationChannelInput,
    responses((status = 200, description = "Adds a notification channel", body = NotificationChannelDto)),
    tag = "notifications"
)]
pub async fn create_channel(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Json(input): Json<NotificationChannelInput>,
) -> Result<Json<NotificationChannelDto>, CustomError> {
    require_admin(&requester)?;
    state
        .notification_channels
        .create(input)
        .map(Json)
        .map_err(map_error)
}

#[utoipa::path(
    put,
    path = "/notifications/channels/{id}",
    request_body = NotificationChannelInput,
    params(("id" = String, Path, description = "The channel's id")),
    responses((status = 200, description = "Changes a notification channel. Masked secrets keep their stored value.", body = NotificationChannelDto)),
    tag = "notifications"
)]
pub async fn update_channel(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
    Json(input): Json<NotificationChannelInput>,
) -> Result<Json<NotificationChannelDto>, CustomError> {
    require_admin(&requester)?;
    state
        .notification_channels
        .update(parse_id(&id)?, input)
        .map(Json)
        .map_err(map_error)
}

#[utoipa::path(
    delete,
    path = "/notifications/channels/{id}",
    params(("id" = String, Path, description = "The channel's id")),
    responses((status = 204, description = "Deletes a notification channel")),
    tag = "notifications"
)]
pub async fn delete_channel(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<StatusCode, CustomError> {
    require_admin(&requester)?;
    state
        .notification_channels
        .delete(parse_id(&id)?)
        .map_err(map_error)?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/notifications/channels/{id}/test",
    params(("id" = String, Path, description = "The channel's id")),
    responses((status = 200, description = "Sends a test notification right away", body = ChannelTestResult)),
    tag = "notifications"
)]
pub async fn test_channel(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<Json<ChannelTestResult>, CustomError> {
    require_admin(&requester)?;
    match state.notification_channels.send_test(parse_id(&id)?).await {
        Ok(()) => Ok(Json(ChannelTestResult {
            success: true,
            error: None,
        })),
        Err(ChannelError::Send(message)) => Ok(Json(ChannelTestResult {
            success: false,
            error: Some(message),
        })),
        Err(other) => Err(map_error(other)),
    }
}

pub fn get_notification_channel_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(list_channels, create_channel))
        .routes(routes!(update_channel, delete_channel))
        .routes(routes!(test_channel))
}

#[cfg(test)]
mod tests {
    use crate::test_support::tests::handle_test_startup;
    use podfetch_notifications::channel::MASKED_SECRET;
    use podfetch_notifications::channels::NotificationChannelDto;
    use serde_json::{Value, json};

    fn webhook(name: &str, url: &str) -> Value {
        json!({
            "name": name,
            "config": { "kind": "webhook", "url": url },
            "linkBaseUrl": "https://podcasts.example.com",
            "onDownloadFailed": false
        })
    }

    #[tokio::test]
    async fn channels_can_be_added_changed_and_deleted() {
        let server = handle_test_startup().await;

        let created = server
            .test_server
            .post("/api/v1/notifications/channels")
            .json(&json!({
                "name": "Phone",
                "config": { "kind": "gotify", "url": "https://gotify.example.com/", "token": "secret" }
            }))
            .await;
        assert_eq!(created.status_code(), 200);
        let created: NotificationChannelDto = created.json();
        assert_eq!(created.config, serde_json::from_value(json!({"kind": "gotify", "url": "https://gotify.example.com", "token": MASKED_SECRET})).unwrap());
        assert!(created.enabled && created.on_new_episode && created.on_download_failed);

        let updated = server
            .test_server
            .put(&format!("/api/v1/notifications/channels/{}", created.id))
            .json(&json!({
                "name": "Phone (muted)",
                "config": { "kind": "gotify", "url": "https://gotify.example.com", "token": MASKED_SECRET },
                "enabled": false
            }))
            .await;
        assert_eq!(updated.status_code(), 200);
        let updated: NotificationChannelDto = updated.json();
        assert_eq!(updated.name, "Phone (muted)");
        assert!(!updated.enabled);

        let listed: Vec<NotificationChannelDto> = server
            .test_server
            .get("/api/v1/notifications/channels")
            .await
            .json();
        assert_eq!(listed, vec![updated.clone()]);

        let deleted = server
            .test_server
            .delete(&format!("/api/v1/notifications/channels/{}", created.id))
            .await;
        assert_eq!(deleted.status_code(), 204);
        let listed: Vec<NotificationChannelDto> = server
            .test_server
            .get("/api/v1/notifications/channels")
            .await
            .json();
        assert!(listed.is_empty());
    }

    #[tokio::test]
    async fn invalid_channels_are_rejected_with_the_reason() {
        let server = handle_test_startup().await;

        let response = server
            .test_server
            .post("/api/v1/notifications/channels")
            .json(&webhook("Hook", "not a url"))
            .await;

        assert_eq!(response.status_code(), 400);
        assert!(
            response
                .text()
                .contains("webhook URL is not a valid address")
        );
    }

    #[tokio::test]
    async fn unknown_channels_are_not_found() {
        let server = handle_test_startup().await;

        for path in [
            "/api/v1/notifications/channels/not-an-id/test",
            "/api/v1/notifications/channels/01a25bbf-0000-7000-8000-000000000000/test",
        ] {
            assert_eq!(server.test_server.post(path).await.status_code(), 404);
        }
        let response = server
            .test_server
            .put("/api/v1/notifications/channels/01a25bbf-0000-7000-8000-000000000000")
            .json(&webhook("Hook", "https://hooks.example.com"))
            .await;
        assert_eq!(response.status_code(), 404);
    }

    #[tokio::test]
    async fn a_failing_test_notification_says_why() {
        let server = handle_test_startup().await;
        // Nothing listens on port 9 of localhost.
        let created: NotificationChannelDto = server
            .test_server
            .post("/api/v1/notifications/channels")
            .json(&webhook("Hook", "http://127.0.0.1:9/hook"))
            .await
            .json();

        let result: Value = server
            .test_server
            .post(&format!(
                "/api/v1/notifications/channels/{}/test",
                created.id
            ))
            .await
            .json();

        assert_eq!(result["success"], false);
        assert!(result["error"].as_str().unwrap().contains("not reachable"));
    }
}
