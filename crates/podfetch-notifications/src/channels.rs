//! Managing notification channels (the settings page) and sending to them.

use crate::channel::{
    ChannelConfig, ChannelEvent, NotificationChannel, NotificationChannelRepository,
    normalize_link_base,
};
use crate::push::{Notice, PushError, PushMessage, Sender};
use chrono::Utc;
use common_infrastructure::error::CustomError;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use utoipa::ToSchema;
use uuid::Uuid;

const MAX_NAME_LENGTH: usize = 100;

/// A channel as the settings page sees it: secrets are masked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct NotificationChannelDto {
    pub id: String,
    pub name: String,
    pub config: ChannelConfig,
    pub link_base_url: Option<String>,
    pub enabled: bool,
    pub on_new_episode: bool,
    pub on_download_failed: bool,
    pub created_at: String,
}

impl From<&NotificationChannel> for NotificationChannelDto {
    fn from(channel: &NotificationChannel) -> Self {
        Self {
            id: channel.id.to_string(),
            name: channel.name.clone(),
            config: channel.config.masked(),
            link_base_url: channel.link_base_url.clone(),
            enabled: channel.enabled,
            on_new_episode: channel.on_new_episode,
            on_download_failed: channel.on_download_failed,
            created_at: channel.created_at.and_utc().to_rfc3339(),
        }
    }
}

/// What the settings page sends to add or change a channel. Secrets sent
/// back masked keep their stored value.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct NotificationChannelInput {
    pub name: String,
    pub config: ChannelConfig,
    #[serde(default)]
    pub link_base_url: Option<String>,
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(default = "yes")]
    pub on_new_episode: bool,
    #[serde(default = "yes")]
    pub on_download_failed: bool,
}

fn yes() -> bool {
    true
}

#[derive(Debug)]
pub enum ChannelError {
    NotFound,
    /// The input is not usable; the message says why.
    Invalid(String),
    /// Sending the test notification failed; the message says why.
    Send(String),
    Storage(CustomError),
}

impl From<CustomError> for ChannelError {
    fn from(error: CustomError) -> Self {
        Self::Storage(error)
    }
}

pub struct ChannelService {
    repository: Arc<dyn NotificationChannelRepository<Error = CustomError>>,
    sender: Sender,
}

impl ChannelService {
    pub fn new(
        repository: Arc<dyn NotificationChannelRepository<Error = CustomError>>,
        sender: Sender,
    ) -> Self {
        Self { repository, sender }
    }

    pub fn list(&self) -> Result<Vec<NotificationChannelDto>, ChannelError> {
        Ok(self.repository.all()?.iter().map(Into::into).collect())
    }

    pub fn create(
        &self,
        input: NotificationChannelInput,
    ) -> Result<NotificationChannelDto, ChannelError> {
        let channel = Self::checked(input, None, Uuid::now_v7(), Utc::now().naive_utc())?;
        self.repository.insert(&channel)?;
        Ok((&channel).into())
    }

    pub fn update(
        &self,
        id: Uuid,
        input: NotificationChannelInput,
    ) -> Result<NotificationChannelDto, ChannelError> {
        let stored = self.repository.get(id)?.ok_or(ChannelError::NotFound)?;
        let channel = Self::checked(input, Some(&stored.config), id, stored.created_at)?;
        self.repository.update(&channel)?;
        Ok((&channel).into())
    }

    pub fn delete(&self, id: Uuid) -> Result<(), ChannelError> {
        if self.repository.delete(id)? {
            Ok(())
        } else {
            Err(ChannelError::NotFound)
        }
    }

    /// Sends a test notification right away, so the settings page can show
    /// whether the channel works.
    pub async fn send_test(&self, id: Uuid) -> Result<(), ChannelError> {
        let channel = self.repository.get(id)?.ok_or(ChannelError::NotFound)?;
        self.send(&channel, &Notice::Test)
            .await
            .map_err(|error| ChannelError::Send(error.message().to_string()))
    }

    /// The ids of the channels that want `event`.
    pub fn channels_for(&self, event: ChannelEvent) -> Result<Vec<Uuid>, CustomError> {
        Ok(self
            .repository
            .all()?
            .into_iter()
            .filter(|channel| channel.wants(event))
            .map(|channel| channel.id)
            .collect())
    }

    /// Sends `notice` to the channel `id`. A channel that was deleted or
    /// switched off in the meantime is skipped.
    pub async fn deliver(&self, id: Uuid, notice: &Notice) -> Result<(), PushError> {
        let channel = self
            .repository
            .get(id)
            .map_err(|error| PushError::Retry(error.to_string()))?;
        match channel {
            Some(channel) if channel.enabled => self.send(&channel, notice).await,
            _ => Ok(()),
        }
    }

    async fn send(&self, channel: &NotificationChannel, notice: &Notice) -> Result<(), PushError> {
        let message = PushMessage::for_notice(notice, channel.link_base_url.as_deref());
        self.sender.send(&channel.config, &message).await
    }

    /// Telegram used to be configured with environment variables. If they
    /// are still set and no channel sends to that chat yet, they become a
    /// channel, so nothing changes for existing setups.
    pub fn import_telegram(&self, bot_token: &str, chat_id: &str) -> Result<bool, CustomError> {
        let exists = self.repository.all()?.iter().any(|channel| {
            matches!(&channel.config, ChannelConfig::Telegram { chat_id: existing, .. } if existing == chat_id)
        });
        if exists {
            return Ok(false);
        }
        self.repository.insert(&NotificationChannel {
            id: Uuid::now_v7(),
            name: "Telegram".to_string(),
            config: ChannelConfig::Telegram {
                bot_token: bot_token.to_string(),
                chat_id: chat_id.to_string(),
            },
            link_base_url: None,
            enabled: true,
            on_new_episode: true,
            // The environment variables only ever sent new episodes.
            on_download_failed: false,
            created_at: Utc::now().naive_utc(),
        })?;
        Ok(true)
    }

    fn checked(
        input: NotificationChannelInput,
        stored: Option<&ChannelConfig>,
        id: Uuid,
        created_at: chrono::NaiveDateTime,
    ) -> Result<NotificationChannel, ChannelError> {
        let name = input.name.trim().to_string();
        if name.is_empty() {
            return Err(ChannelError::Invalid("The channel needs a name".into()));
        }
        if name.chars().count() > MAX_NAME_LENGTH {
            return Err(ChannelError::Invalid(format!(
                "The name can have at most {MAX_NAME_LENGTH} characters"
            )));
        }
        let config = input.config.keeping_secrets_of(stored);
        config.validate().map_err(ChannelError::Invalid)?;
        let link_base_url = normalize_link_base(input.link_base_url.as_deref());
        if let Some(link) = &link_base_url
            && !(link.starts_with("http://") || link.starts_with("https://"))
        {
            return Err(ChannelError::Invalid(
                "The PodFetch address must start with http:// or https://".into(),
            ));
        }
        Ok(NotificationChannel {
            id,
            name,
            config,
            link_base_url,
            enabled: input.enabled,
            on_new_episode: input.on_new_episode,
            on_download_failed: input.on_download_failed,
            created_at,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::channel::MASKED_SECRET;
    use std::sync::Mutex;

    #[derive(Default)]
    struct InMemory(Mutex<Vec<NotificationChannel>>);

    impl NotificationChannelRepository for InMemory {
        type Error = CustomError;

        fn all(&self) -> Result<Vec<NotificationChannel>, CustomError> {
            Ok(self.0.lock().unwrap().clone())
        }
        fn get(&self, id: Uuid) -> Result<Option<NotificationChannel>, CustomError> {
            Ok(self.0.lock().unwrap().iter().find(|c| c.id == id).cloned())
        }
        fn insert(&self, channel: &NotificationChannel) -> Result<(), CustomError> {
            self.0.lock().unwrap().push(channel.clone());
            Ok(())
        }
        fn update(&self, channel: &NotificationChannel) -> Result<(), CustomError> {
            let mut channels = self.0.lock().unwrap();
            let slot = channels.iter_mut().find(|c| c.id == channel.id).unwrap();
            *slot = channel.clone();
            Ok(())
        }
        fn delete(&self, id: Uuid) -> Result<bool, CustomError> {
            let mut channels = self.0.lock().unwrap();
            let before = channels.len();
            channels.retain(|c| c.id != id);
            Ok(channels.len() < before)
        }
    }

    fn service() -> (ChannelService, Arc<InMemory>) {
        let repository = Arc::new(InMemory::default());
        (
            ChannelService::new(repository.clone(), Sender::new()),
            repository,
        )
    }

    fn gotify(name: &str, token: &str) -> NotificationChannelInput {
        NotificationChannelInput {
            name: name.into(),
            config: ChannelConfig::Gotify {
                url: "https://gotify.example.com/".into(),
                token: token.into(),
            },
            link_base_url: Some("https://podcasts.example.com".into()),
            enabled: true,
            on_new_episode: true,
            on_download_failed: false,
        }
    }

    #[test]
    fn creates_channels_with_masked_secrets_in_the_answer() {
        let (service, repository) = service();

        let created = service.create(gotify("  Phone ", "secret")).unwrap();

        assert_eq!(created.name, "Phone");
        assert_eq!(
            created.config,
            ChannelConfig::Gotify {
                url: "https://gotify.example.com".into(),
                token: MASKED_SECRET.into()
            }
        );
        assert_eq!(
            created.link_base_url.as_deref(),
            Some("https://podcasts.example.com/")
        );
        // Cloned, so the lock is released before `list` takes it again.
        let stored = repository.0.lock().unwrap()[0].clone();
        assert_eq!(
            stored.config,
            ChannelConfig::Gotify {
                url: "https://gotify.example.com".into(),
                token: "secret".into()
            }
        );
        assert_eq!(service.list().unwrap(), vec![created]);
    }

    #[test]
    fn updating_with_the_masked_secret_keeps_it() {
        let (service, repository) = service();
        let created = service.create(gotify("Phone", "secret")).unwrap();
        let id = Uuid::parse_str(&created.id).unwrap();

        let mut edited = gotify("Phone 2", MASKED_SECRET);
        edited.enabled = false;
        let updated = service.update(id, edited).unwrap();

        assert_eq!(updated.name, "Phone 2");
        assert!(!updated.enabled);
        assert_eq!(updated.created_at, created.created_at);
        assert!(matches!(
            &repository.0.lock().unwrap()[0].config,
            ChannelConfig::Gotify { token, .. } if token == "secret"
        ));
    }

    #[test]
    fn rejects_unusable_input() {
        let (service, _) = service();
        let invalid = |input: NotificationChannelInput| match service.create(input) {
            Err(ChannelError::Invalid(message)) => message,
            other => panic!("expected invalid, got {other:?}"),
        };

        assert!(invalid(gotify(" ", "t")).contains("needs a name"));
        assert!(invalid(gotify(&"x".repeat(101), "t")).contains("at most 100"));
        assert!(invalid(gotify("Phone", "")).contains("token is missing"));
        let mut bad_link = gotify("Phone", "t");
        bad_link.link_base_url = Some("podcasts.example.com".into());
        assert!(invalid(bad_link).contains("http://"));
        assert!(matches!(
            service.update(Uuid::now_v7(), gotify("Phone", "t")),
            Err(ChannelError::NotFound)
        ));
        assert!(matches!(
            service.delete(Uuid::now_v7()),
            Err(ChannelError::NotFound)
        ));
    }

    #[test]
    fn only_enabled_channels_that_want_the_event_get_it() {
        let (service, _) = service();
        let new_only = service.create(gotify("New episodes", "t")).unwrap();
        let mut failures = gotify("Failures", "t");
        failures.on_new_episode = false;
        failures.on_download_failed = true;
        let failures = service.create(failures).unwrap();
        let mut off = gotify("Off", "t");
        off.enabled = false;
        service.create(off).unwrap();

        let ids = |event| -> Vec<String> {
            service
                .channels_for(event)
                .unwrap()
                .iter()
                .map(Uuid::to_string)
                .collect()
        };
        assert_eq!(ids(ChannelEvent::NewEpisode), vec![new_only.id]);
        assert_eq!(ids(ChannelEvent::DownloadFailed), vec![failures.id]);
    }

    #[test]
    fn imports_the_telegram_environment_once() {
        let (service, repository) = service();

        assert!(service.import_telegram("1:abc", "42").unwrap());
        assert!(!service.import_telegram("1:abc", "42").unwrap());

        let channels = repository.0.lock().unwrap();
        assert_eq!(channels.len(), 1);
        assert_eq!(channels[0].name, "Telegram");
        assert!(channels[0].on_new_episode && !channels[0].on_download_failed);
    }

    #[tokio::test]
    async fn deleted_or_switched_off_channels_are_skipped() {
        let (service, _) = service();
        // Unreachable on purpose: delivering would fail if it were tried.
        let mut input = gotify("Off", "t");
        input.config = ChannelConfig::Webhook {
            url: "http://127.0.0.1:9/".into(),
        };
        input.enabled = false;
        let off = service.create(input).unwrap();

        let id = Uuid::parse_str(&off.id).unwrap();
        assert_eq!(service.deliver(id, &Notice::Test).await, Ok(()));
        assert_eq!(service.deliver(Uuid::now_v7(), &Notice::Test).await, Ok(()));
    }
}
