//! Publishing onto the event bus from web code. The bus itself is
//! injected (`AppState::event_bus`); this only adds the logging.
//!
//! The events themselves belong to their contexts: `podfetch_catalog::events`
//! (podcast refreshed/removed), `podfetch_media::events` (episode
//! downloaded / download failed), `podfetch_library::events` (podcast favor
//! changed).

use podfetch_events::{Event, EventBus};

/// Publishes `event`. A failure is logged and does not fail what caused it.
pub(crate) fn publish<E: Event>(bus: &EventBus, event: &E) {
    if let Err(err) = bus.publish(event) {
        tracing::error!("Could not publish {}: {err}", E::TYPE);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use podfetch_catalog::events::PodcastRefreshed;
    use podfetch_media::events::{EpisodeDownloadFailed, EpisodeDownloaded};
    use podfetch_notifications::inbound;

    /// The notifications context reads these events with its own types;
    /// this pins the contract between both sides.
    #[test]
    fn notifications_can_read_episode_downloaded() {
        let published = EpisodeDownloaded {
            episode_id: "e1".into(),
            episode_name: "Episode 1".into(),
            podcast_id: "p1".into(),
            podcast_name: "Podcast".into(),
            catalog_episode_id: Some("c1".into()),
        };
        let read: inbound::EpisodeDownloaded =
            serde_json::from_value(serde_json::to_value(&published).unwrap()).unwrap();
        assert_eq!(EpisodeDownloaded::TYPE, inbound::EpisodeDownloaded::TYPE);
        assert_eq!(
            EpisodeDownloaded::VERSION,
            inbound::EpisodeDownloaded::VERSION
        );
        assert_eq!(read.episode_id, "e1");
        assert_eq!(read.episode_name, "Episode 1");
        assert_eq!(read.podcast_name, "Podcast");
    }

    #[test]
    fn notifications_can_read_episode_download_failed() {
        let published = EpisodeDownloadFailed {
            episode_id: "e1".into(),
            episode_name: "Episode 1".into(),
            podcast_id: "p1".into(),
            reason: "timeout".into(),
            catalog_episode_id: Some("c1".into()),
        };
        let read: inbound::EpisodeDownloadFailed =
            serde_json::from_value(serde_json::to_value(&published).unwrap()).unwrap();
        assert_eq!(
            EpisodeDownloadFailed::TYPE,
            inbound::EpisodeDownloadFailed::TYPE
        );
        assert_eq!(
            EpisodeDownloadFailed::VERSION,
            inbound::EpisodeDownloadFailed::VERSION
        );
        assert_eq!(read.reason, "timeout");
        assert_eq!(read.catalog_episode_id.as_deref(), Some("c1"));
    }

    /// The transcripts context reads `episode_downloaded` with its own type.
    #[test]
    fn transcripts_can_read_episode_downloaded() {
        let published = EpisodeDownloaded {
            episode_id: "feed-e1".into(),
            episode_name: "Episode 1".into(),
            podcast_id: "p1".into(),
            podcast_name: "Podcast".into(),
            catalog_episode_id: Some("c1".into()),
        };
        let read: podfetch_transcripts::inbound::EpisodeDownloaded =
            serde_json::from_value(serde_json::to_value(&published).unwrap()).unwrap();
        assert_eq!(
            EpisodeDownloaded::TYPE,
            podfetch_transcripts::inbound::EpisodeDownloaded::TYPE
        );
        assert_eq!(read.catalog_episode_id.as_deref(), Some("c1"));
        assert_eq!(read.podcast_id, "p1");

        // Events stored before the catalog id was sent still read.
        let old: podfetch_transcripts::inbound::EpisodeDownloaded = serde_json::from_value(
            serde_json::json!({"episode_id": "feed-e1", "episode_name": "E", "podcast_id": "p1", "podcast_name": "P"}),
        )
        .unwrap();
        assert_eq!(old.catalog_episode_id, None);
    }

    /// The media library reads `podcast.refreshed` with its own type.
    #[test]
    fn media_can_read_podcast_refreshed() {
        let published = PodcastRefreshed {
            podcast_id: "p1".into(),
            podcast_name: "Podcast".into(),
        };
        let read: podfetch_media::inbound::PodcastRefreshed =
            serde_json::from_value(serde_json::to_value(&published).unwrap()).unwrap();
        assert_eq!(
            PodcastRefreshed::TYPE,
            podfetch_media::inbound::PodcastRefreshed::TYPE
        );
        assert_eq!(
            PodcastRefreshed::VERSION,
            podfetch_media::inbound::PodcastRefreshed::VERSION
        );
        assert_eq!(read.podcast_id, "p1");
    }

    /// Full path: the download code publishes, the processor delivers and
    /// the notifications context stores the in-app notifications.
    #[tokio::test]
    async fn download_events_end_up_as_in_app_notifications() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let state = crate::test_support::tests::app_state();
        let processor = state.event_bus.spawn_processor();

        publish(
            &state.event_bus,
            &EpisodeDownloaded {
                episode_id: "episode-ok".into(),
                episode_name: "Fresh Episode".into(),
                podcast_id: "p1".into(),
                podcast_name: "Podcast".into(),
                catalog_episode_id: Some("c-ok".into()),
            },
        );
        publish(
            &state.event_bus,
            &EpisodeDownloadFailed {
                episode_id: "episode-broken".into(),
                episode_name: "Broken Episode".into(),
                podcast_id: "p1".into(),
                reason: "404".into(),
                catalog_episode_id: Some("c-broken".into()),
            },
        );

        let mut unread = Vec::new();
        for _ in 0..100 {
            unread = state
                .notification_service
                .get_unread_notifications()
                .unwrap();
            if unread.len() >= 2 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        processor.stop(std::time::Duration::from_secs(1)).await;

        let find = |kind: &str| {
            unread
                .iter()
                .find(|n| n.type_of_message == kind)
                .unwrap_or_else(|| panic!("no {kind} notification in {unread:?}"))
        };
        assert_eq!(find("Download").message, "Fresh Episode");
        assert_eq!(find("Download").episode_id.as_deref(), Some("c-ok"));
        assert_eq!(find("Download").podcast_id.as_deref(), Some("p1"));
        // The reason apart from the name, so the list can show both.
        let failed = find("DownloadFailed");
        assert_eq!(failed.message, "Broken Episode");
        assert_eq!(failed.detail.as_deref(), Some("404"));
        assert_eq!(failed.episode_id.as_deref(), Some("c-broken"));
        assert_eq!(unread.len(), 2);
    }
}
