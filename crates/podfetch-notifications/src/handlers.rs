//! Event handlers of the notifications context.
//!
//! Each reaction is its own handler, so the event bus retries them
//! independently. For the channels a download event is fanned out into one
//! [`ChannelNotification`] per channel: a channel that is down is retried on
//! its own, without notifying the others twice.

use crate::channel::ChannelEvent;
use crate::channels::ChannelService;
use crate::inbound::{EpisodeDownloadFailed, EpisodeDownloaded};
use crate::push::{Notice, PushError};
use crate::service::{About, NotificationKind, NotificationService};
use podfetch_events::{Event, EventBus, EventBusError, EventMeta, HandlerError};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Weak};
use uuid::Uuid;

pub const INBOX_ON_DOWNLOAD: &str = "notifications.inbox_on_download";
pub const INBOX_ON_DOWNLOAD_FAILED: &str = "notifications.inbox_on_download_failed";
pub const CHANNELS_ON_DOWNLOAD: &str = "notifications.channels_on_download";
pub const CHANNELS_ON_DOWNLOAD_FAILED: &str = "notifications.channels_on_download_failed";
pub const DELIVER_TO_CHANNEL: &str = "notifications.deliver_to_channel";

/// One notification for one channel. Owned by this context.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChannelNotification {
    pub channel_id: Uuid,
    pub notice: Notice,
}

impl Event for ChannelNotification {
    const TYPE: &'static str = "notifications.channel_notification";

    fn aggregate_id(&self) -> String {
        self.channel_id.to_string()
    }
}

/// Registers the handlers of this context.
pub fn subscribe(
    bus: &Arc<EventBus>,
    service: Arc<NotificationService>,
    channels: Arc<ChannelService>,
) {
    let inbox = service.clone();
    bus.subscribe::<EpisodeDownloaded, _, _>(INBOX_ON_DOWNLOAD, move |event, _| {
        let inbox = inbox.clone();
        async move {
            let about = About {
                episode_id: event.catalog_episode_id,
                podcast_id: event.podcast_id,
                detail: None,
            };
            inbox
                .notify(NotificationKind::Download, event.episode_name, about)
                .map(|_| ())
                .map_err(|e| HandlerError::retry(e.to_string()))
        }
    });

    let inbox = service;
    bus.subscribe::<EpisodeDownloadFailed, _, _>(INBOX_ON_DOWNLOAD_FAILED, move |event, _| {
        let inbox = inbox.clone();
        async move {
            let about = About {
                episode_id: event.catalog_episode_id,
                podcast_id: event.podcast_id,
                detail: Some(event.reason),
            };
            inbox
                .notify(NotificationKind::DownloadFailed, event.episode_name, about)
                .map(|_| ())
                .map_err(|e| HandlerError::retry(e.to_string()))
        }
    });

    // The bus owns its handlers: holding it strongly here would be a cycle
    // that keeps the bus and its database pool alive for ever.
    let (fan_out, publisher) = (channels.clone(), Arc::downgrade(bus));
    bus.subscribe::<EpisodeDownloaded, _, _>(CHANNELS_ON_DOWNLOAD, move |event, meta| {
        let (channels, bus) = (fan_out.clone(), publisher.clone());
        async move {
            let notice = Notice::NewEpisode {
                podcast_id: event.podcast_id,
                podcast_name: event.podcast_name,
                episode_id: event.catalog_episode_id,
                episode_name: event.episode_name,
            };
            notify_channels(&bus, &channels, ChannelEvent::NewEpisode, notice, &meta)
        }
    });

    let (fan_out, publisher) = (channels.clone(), Arc::downgrade(bus));
    bus.subscribe::<EpisodeDownloadFailed, _, _>(
        CHANNELS_ON_DOWNLOAD_FAILED,
        move |event, meta| {
            let (channels, bus) = (fan_out.clone(), publisher.clone());
            async move {
                let notice = Notice::DownloadFailed {
                    podcast_id: event.podcast_id,
                    episode_name: event.episode_name,
                    reason: event.reason,
                };
                notify_channels(&bus, &channels, ChannelEvent::DownloadFailed, notice, &meta)
            }
        },
    );

    bus.subscribe::<ChannelNotification, _, _>(DELIVER_TO_CHANNEL, move |event, _| {
        let channels = channels.clone();
        async move {
            channels
                .deliver(event.channel_id, &event.notice)
                .await
                .map_err(|error| match error {
                    PushError::Retry(message) => HandlerError::retry(message),
                    PushError::Permanent(message) => HandlerError::permanent(message),
                })
        }
    });
}

/// Publishes one [`ChannelNotification`] per interested channel, all in one
/// transaction: a retry of this handler cannot notify a channel twice.
fn notify_channels(
    bus: &Weak<EventBus>,
    channels: &ChannelService,
    event: ChannelEvent,
    notice: Notice,
    meta: &EventMeta,
) -> Result<(), HandlerError> {
    let ids = channels
        .channels_for(event)
        .map_err(|e| HandlerError::retry(e.to_string()))?;
    if ids.is_empty() {
        return Ok(());
    }
    let Some(bus) = bus.upgrade() else {
        // The application is shutting down; the event is retried after the next start.
        return Err(HandlerError::retry("the event bus is shutting down"));
    };
    let correlation = meta.correlation_id.unwrap_or(meta.id);
    bus.transaction::<_, EventBusError>(|tx| {
        for channel_id in ids {
            tx.publish_correlated(
                &ChannelNotification {
                    channel_id,
                    notice: notice.clone(),
                },
                Some(correlation),
            )?;
        }
        Ok(())
    })
    .map_err(|e| HandlerError::retry(e.to_string()))
}
