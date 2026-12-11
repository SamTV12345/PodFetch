use serde::Deserialize;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq, Eq, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Notification {
    pub id: String,
    pub type_of_message: String,
    pub message: String,
    pub created_at: String,
    /// "unread", "read" or "dismissed".
    pub status: String,
    /// The catalog id of the episode it is about, if any.
    #[serde(default)]
    pub episode_id: Option<String>,
    #[serde(default)]
    pub podcast_id: Option<String>,
    /// More about it, e.g. why a download failed.
    #[serde(default)]
    pub detail: Option<String>,
}

impl From<crate::domain::Notification> for Notification {
    fn from(value: crate::domain::Notification) -> Self {
        Self {
            id: value.id.to_string(),
            type_of_message: value.type_of_message,
            message: value.message,
            created_at: value.created_at,
            status: value.status,
            episode_id: value.episode_id,
            podcast_id: value.podcast_id,
            detail: value.detail,
        }
    }
}

impl From<Notification> for crate::domain::Notification {
    fn from(value: Notification) -> Self {
        Self {
            id: Uuid::parse_str(&value.id).unwrap_or_else(|_| Uuid::nil()),
            type_of_message: value.type_of_message,
            message: value.message,
            created_at: value.created_at,
            status: value.status,
            episode_id: value.episode_id,
            podcast_id: value.podcast_id,
            detail: value.detail,
        }
    }
}

#[derive(Deserialize, Debug, ToSchema)]
pub struct NotificationId {
    pub id: String,
}

pub trait NotificationApplicationService {
    type Error;

    fn get_unread_notifications(&self) -> Result<Vec<Notification>, Self::Error>;
    fn dismiss_notification(&self, id: Uuid) -> Result<(), Self::Error>;
    fn dismiss_all_notifications(&self) -> Result<usize, Self::Error>;
}

pub fn get_unread_notifications<S>(service: &S) -> Result<Vec<Notification>, S::Error>
where
    S: NotificationApplicationService,
{
    service.get_unread_notifications()
}

pub fn dismiss_notification<S>(service: &S, id: Uuid) -> Result<(), S::Error>
where
    S: NotificationApplicationService,
{
    service.dismiss_notification(id)
}
