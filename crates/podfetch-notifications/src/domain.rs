use uuid::Uuid;

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct Notification {
    pub id: Uuid,
    pub type_of_message: String,
    pub message: String,
    pub created_at: String,
    pub status: String,
    /// The catalog id of the episode it is about, if any.
    pub episode_id: Option<String>,
    pub podcast_id: Option<String>,
    /// More about it, e.g. why a download failed.
    pub detail: Option<String>,
}

pub trait NotificationRepository: Send + Sync {
    type Error;

    fn create(&self, notification: Notification) -> Result<Notification, Self::Error>;
    fn get_unread_notifications(&self) -> Result<Vec<Notification>, Self::Error>;
    /// The newest `limit` notifications that aren't dismissed, newest first.
    fn get_recent_notifications(&self, limit: i64) -> Result<Vec<Notification>, Self::Error>;
    fn update_status_of_notification(&self, id: Uuid, status: &str) -> Result<(), Self::Error>;
    /// Set the status of all notifications that have one of `from`; returns
    /// how many changed.
    fn update_status_of_all(&self, from: &[&str], status: &str) -> Result<usize, Self::Error>;
}
