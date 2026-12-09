//! Event handlers of the notifications context.
//!
//! Each reaction is its own handler, so the event bus retries them
//! independently: a Telegram outage is retried without creating the in-app
//! notification a second time.

use crate::inbound::{EpisodeDownloadFailed, EpisodeDownloaded};
use crate::push::{self, PushError, PushMessage, PushNotifier};
use crate::service::{NotificationKind, NotificationService};
use crate::telegram::{TelegramNotifier, new_episode_message};
use podfetch_events::{EventBus, HandlerError};
use std::sync::Arc;

pub const INBOX_ON_DOWNLOAD: &str = "notifications.inbox_on_download";
pub const INBOX_ON_DOWNLOAD_FAILED: &str = "notifications.inbox_on_download_failed";
pub const TELEGRAM_ON_DOWNLOAD: &str = "notifications.telegram_on_download";
pub const NTFY_ON_DOWNLOAD: &str = "notifications.ntfy_on_download";
pub const NTFY_ON_DOWNLOAD_FAILED: &str = "notifications.ntfy_on_download_failed";
pub const GOTIFY_ON_DOWNLOAD: &str = "notifications.gotify_on_download";
pub const GOTIFY_ON_DOWNLOAD_FAILED: &str = "notifications.gotify_on_download_failed";
pub const WEBHOOK_ON_DOWNLOAD: &str = "notifications.webhook_on_download";
pub const WEBHOOK_ON_DOWNLOAD_FAILED: &str = "notifications.webhook_on_download_failed";

/// The push channels; each gets its own handlers so they retry independently.
#[derive(Clone, Copy)]
enum Channel {
    Ntfy,
    Gotify,
    Webhook,
}

impl Channel {
    fn configured(push: &PushNotifier) -> Vec<Self> {
        let config = push.config();
        [
            (config.ntfy.is_some(), Self::Ntfy),
            (config.gotify.is_some(), Self::Gotify),
            (config.webhook_url.is_some(), Self::Webhook),
        ]
        .into_iter()
        .filter_map(|(on, channel)| on.then_some(channel))
        .collect()
    }

    fn handler_names(self) -> (&'static str, &'static str) {
        match self {
            Self::Ntfy => (NTFY_ON_DOWNLOAD, NTFY_ON_DOWNLOAD_FAILED),
            Self::Gotify => (GOTIFY_ON_DOWNLOAD, GOTIFY_ON_DOWNLOAD_FAILED),
            Self::Webhook => (WEBHOOK_ON_DOWNLOAD, WEBHOOK_ON_DOWNLOAD_FAILED),
        }
    }

    async fn send(self, push: &PushNotifier, message: &PushMessage) -> Result<(), HandlerError> {
        let sent = match self {
            Self::Ntfy => push.send_ntfy(message).await,
            Self::Gotify => push.send_gotify(message).await,
            Self::Webhook => push.send_webhook(message).await,
        };
        sent.map_err(|error| match error {
            PushError::Retry(message) => HandlerError::retry(message),
            PushError::Permanent(message) => HandlerError::permanent(message),
        })
    }
}

/// Registers the handlers of this context. Telegram and the push channels
/// are only subscribed when they are configured.
pub fn subscribe(
    bus: &EventBus,
    service: Arc<NotificationService>,
    telegram: Option<TelegramNotifier>,
    push: Option<PushNotifier>,
) {
    let inbox = service.clone();
    bus.subscribe::<EpisodeDownloaded, _, _>(INBOX_ON_DOWNLOAD, move |event, _| {
        let inbox = inbox.clone();
        async move {
            inbox
                .notify(NotificationKind::Download, event.episode_name)
                .map(|_| ())
                .map_err(|e| HandlerError::retry(e.to_string()))
        }
    });

    let inbox = service;
    bus.subscribe::<EpisodeDownloadFailed, _, _>(INBOX_ON_DOWNLOAD_FAILED, move |event, _| {
        let inbox = inbox.clone();
        async move {
            inbox
                .notify(
                    NotificationKind::DownloadFailed,
                    format!("{} ({})", event.episode_name, event.reason),
                )
                .map(|_| ())
                .map_err(|e| HandlerError::retry(e.to_string()))
        }
    });

    if let Some(telegram) = telegram {
        bus.subscribe::<EpisodeDownloaded, _, _>(TELEGRAM_ON_DOWNLOAD, move |event, _| {
            let telegram = telegram.clone();
            async move {
                let text = new_episode_message(&event.episode_name, &event.podcast_name);
                tokio::task::spawn_blocking(move || telegram.send_html(text))
                    .await
                    .map_err(|e| HandlerError::retry(e.to_string()))?
                    .map_err(HandlerError::retry)
            }
        });
    }

    if let Some(push) = push {
        subscribe_push(bus, push);
    }
}

fn subscribe_push(bus: &EventBus, push: PushNotifier) {
    for channel in Channel::configured(&push) {
        let (on_download, on_failure) = channel.handler_names();

        let notifier = push.clone();
        bus.subscribe::<EpisodeDownloaded, _, _>(on_download, move |event, _| {
            let notifier = notifier.clone();
            async move {
                let message = push::new_episode(
                    notifier.config().public_url.as_deref(),
                    event.podcast_id.as_deref(),
                    &event.podcast_name,
                    event.catalog_episode_id.as_deref(),
                    &event.episode_name,
                );
                channel.send(&notifier, &message).await
            }
        });

        let notifier = push.clone();
        bus.subscribe::<EpisodeDownloadFailed, _, _>(on_failure, move |event, _| {
            let notifier = notifier.clone();
            async move {
                let message = push::download_failed(
                    notifier.config().public_url.as_deref(),
                    event.podcast_id.as_deref(),
                    &event.episode_name,
                    &event.reason,
                );
                channel.send(&notifier, &message).await
            }
        });
    }
}
