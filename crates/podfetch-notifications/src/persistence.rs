use crate::channel::{ChannelConfig, NotificationChannel, NotificationChannelRepository};
use crate::domain::{Notification, NotificationRepository};
use common_infrastructure::db::{Database, PersistenceError};
use common_infrastructure::error::CustomError;
use diesel::prelude::{AsChangeset, Insertable, Queryable};
use diesel::{ExpressionMethods, OptionalExtension, QueryDsl, RunQueryDsl};
use uuid::Uuid;

diesel::table! {
    notifications (id) {
        id -> Text,
        type_of_message -> Text,
        message -> Text,
        created_at -> Text,
        status -> Text,
        episode_id -> Nullable<Text>,
        podcast_id -> Nullable<Text>,
        detail -> Nullable<Text>,
    }
}

#[derive(Queryable, Insertable, AsChangeset, Debug, Clone)]
#[diesel(table_name = notifications)]
struct NotificationEntity {
    id: String,
    type_of_message: String,
    message: String,
    created_at: String,
    status: String,
    episode_id: Option<String>,
    podcast_id: Option<String>,
    detail: Option<String>,
}

impl From<NotificationEntity> for Notification {
    fn from(value: NotificationEntity) -> Self {
        Self {
            id: Uuid::parse_str(&value.id).expect("valid uuid in db"),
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

pub struct DieselNotificationRepository {
    database: Database,
}

impl DieselNotificationRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl NotificationRepository for DieselNotificationRepository {
    type Error = PersistenceError;

    fn create(&self, notification: Notification) -> Result<Notification, Self::Error> {
        use self::notifications::dsl::*;

        let new_id = Uuid::now_v7().to_string();
        let mut conn = self.database.connection()?;
        common_infrastructure::write_returning!(
            conn,
            diesel::insert_into(notifications).values((
                id.eq(&new_id),
                type_of_message.eq(notification.type_of_message),
                message.eq(notification.message),
                created_at.eq(notification.created_at),
                status.eq(notification.status),
                episode_id.eq(notification.episode_id),
                podcast_id.eq(notification.podcast_id),
                detail.eq(notification.detail),
            )),
            notifications.find(&new_id),
            NotificationEntity
        )
        .map(Into::into)
        .map_err(Into::into)
    }

    fn get_unread_notifications(&self) -> Result<Vec<Notification>, Self::Error> {
        use self::notifications::dsl::*;

        notifications
            .filter(status.eq("unread"))
            .order(created_at.desc())
            .load::<NotificationEntity>(&mut self.database.connection()?)
            .map(|items| items.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn get_recent_notifications(&self, limit: i64) -> Result<Vec<Notification>, Self::Error> {
        use self::notifications::dsl::*;

        notifications
            .filter(status.ne(crate::service::DISMISSED))
            .order(created_at.desc())
            .limit(limit)
            .load::<NotificationEntity>(&mut self.database.connection()?)
            .map(|items| items.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn update_status_of_notification(
        &self,
        id_to_update: Uuid,
        status_update: &str,
    ) -> Result<(), Self::Error> {
        use self::notifications::dsl::*;

        diesel::update(notifications.filter(id.eq(id_to_update.to_string())))
            .set(status.eq(status_update))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update_status_of_all(
        &self,
        from: &[&str],
        status_update: &str,
    ) -> Result<usize, Self::Error> {
        use self::notifications::dsl::*;

        diesel::update(notifications.filter(status.eq_any(from)))
            .set(status.eq(status_update))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }
}

/// [`NotificationRepository`] with the error type the web layer works with.
pub struct NotificationRepositoryImpl {
    inner: DieselNotificationRepository,
}

impl NotificationRepositoryImpl {
    pub fn new(database: Database) -> Self {
        Self {
            inner: DieselNotificationRepository::new(database),
        }
    }
}

impl NotificationRepository for NotificationRepositoryImpl {
    type Error = CustomError;

    fn create(&self, notification: Notification) -> Result<Notification, Self::Error> {
        self.inner.create(notification).map_err(Into::into)
    }

    fn get_unread_notifications(&self) -> Result<Vec<Notification>, Self::Error> {
        self.inner.get_unread_notifications().map_err(Into::into)
    }

    fn update_status_of_notification(&self, id: Uuid, status: &str) -> Result<(), Self::Error> {
        self.inner
            .update_status_of_notification(id, status)
            .map_err(Into::into)
    }

    fn get_recent_notifications(&self, limit: i64) -> Result<Vec<Notification>, Self::Error> {
        self.inner
            .get_recent_notifications(limit)
            .map_err(Into::into)
    }

    fn update_status_of_all(&self, from: &[&str], status: &str) -> Result<usize, Self::Error> {
        self.inner
            .update_status_of_all(from, status)
            .map_err(Into::into)
    }
}

diesel::table! {
    notification_channels (id) {
        id -> Text,
        name -> Text,
        kind -> Text,
        config -> Text,
        link_base_url -> Nullable<Text>,
        enabled -> Bool,
        on_new_episode -> Bool,
        on_download_failed -> Bool,
        created_at -> Timestamp,
    }
}

#[derive(Queryable, Insertable, AsChangeset, Debug, Clone)]
#[diesel(table_name = notification_channels)]
#[diesel(treat_none_as_null = true)]
struct NotificationChannelEntity {
    id: String,
    name: String,
    kind: String,
    config: String,
    link_base_url: Option<String>,
    enabled: bool,
    on_new_episode: bool,
    on_download_failed: bool,
    created_at: chrono::NaiveDateTime,
}

impl NotificationChannelEntity {
    fn from_domain(channel: &NotificationChannel) -> Self {
        Self {
            id: channel.id.to_string(),
            name: channel.name.clone(),
            kind: channel.config.kind().to_string(),
            // Plain strings in an enum: serialising cannot fail.
            config: serde_json::to_string(&channel.config).expect("channel config serialises"),
            link_base_url: channel.link_base_url.clone(),
            enabled: channel.enabled,
            on_new_episode: channel.on_new_episode,
            on_download_failed: channel.on_download_failed,
            created_at: channel.created_at,
        }
    }

    /// `None` for rows that cannot be read (a hand-edited config); they are
    /// logged and skipped instead of breaking every notification.
    fn into_domain(self) -> Option<NotificationChannel> {
        let id = Uuid::parse_str(&self.id).ok()?;
        let config = match serde_json::from_str::<ChannelConfig>(&self.config) {
            Ok(config) => config,
            Err(error) => {
                tracing::error!(
                    "Notification channel {} has an unreadable config: {error}",
                    self.id
                );
                return None;
            }
        };
        Some(NotificationChannel {
            id,
            name: self.name,
            config,
            link_base_url: self.link_base_url,
            enabled: self.enabled,
            on_new_episode: self.on_new_episode,
            on_download_failed: self.on_download_failed,
            created_at: self.created_at,
        })
    }
}

pub struct DieselNotificationChannelRepository {
    database: Database,
}

impl DieselNotificationChannelRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl NotificationChannelRepository for DieselNotificationChannelRepository {
    type Error = CustomError;

    fn all(&self) -> Result<Vec<NotificationChannel>, Self::Error> {
        use self::notification_channels::dsl::*;
        let rows = notification_channels
            .order(created_at.asc())
            .load::<NotificationChannelEntity>(&mut self.database.connection()?)
            .map_err(PersistenceError::from)?;
        Ok(rows
            .into_iter()
            .filter_map(NotificationChannelEntity::into_domain)
            .collect())
    }

    fn get(&self, channel_id: Uuid) -> Result<Option<NotificationChannel>, Self::Error> {
        use self::notification_channels::dsl::*;
        let row = notification_channels
            .filter(id.eq(channel_id.to_string()))
            .first::<NotificationChannelEntity>(&mut self.database.connection()?)
            .optional()
            .map_err(PersistenceError::from)?;
        Ok(row.and_then(NotificationChannelEntity::into_domain))
    }

    fn insert(&self, channel: &NotificationChannel) -> Result<(), Self::Error> {
        use self::notification_channels::dsl::*;
        diesel::insert_into(notification_channels)
            .values(NotificationChannelEntity::from_domain(channel))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(|e| PersistenceError::from(e).into())
    }

    fn update(&self, channel: &NotificationChannel) -> Result<(), Self::Error> {
        use self::notification_channels::dsl::*;
        diesel::update(notification_channels.filter(id.eq(channel.id.to_string())))
            .set(NotificationChannelEntity::from_domain(channel))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(|e| PersistenceError::from(e).into())
    }

    fn delete(&self, channel_id: Uuid) -> Result<bool, Self::Error> {
        use self::notification_channels::dsl::*;
        diesel::delete(notification_channels.filter(id.eq(channel_id.to_string())))
            .execute(&mut self.database.connection()?)
            .map(|deleted| deleted > 0)
            .map_err(|e| PersistenceError::from(e).into())
    }
}
