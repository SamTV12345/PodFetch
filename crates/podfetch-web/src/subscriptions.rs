//! Wiring of the catalog's subscriptions. The media library stores the
//! podcast's directory and cover; the first refresh runs right after the
//! podcast is added, and the UI hears about both.

use crate::feeds::FeedPipeline;
use crate::server::ChatServerHandle;
use crate::services::podcast::service::PodcastService;
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use podfetch_catalog::persistence::podcast::PodcastEntity;
use podfetch_catalog::subscribe::SubscribeRequest;
use podfetch_events::EventBus;
use std::sync::Arc;
use uuid::Uuid;

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, CustomError> + Send + 'static,
) -> Result<T, CustomError> {
    tokio::task::spawn_blocking(work).await.map_err(|e| {
        tracing::error!("Blocking task failed: {e}");
        CustomError::from(CustomErrorInner::Unknown(ErrorSeverity::Error))
    })?
}

/// Adds a podcast and runs its first refresh.
pub async fn subscribe(
    bus: Arc<EventBus>,
    ui: ChatServerHandle,
    feeds: Arc<FeedPipeline>,
    request: SubscribeRequest,
) -> Result<PodcastEntity, CustomError> {
    let adding = feeds.clone();
    let podcast: PodcastEntity = blocking(move || adding.add(request)).await?.into();
    ui.broadcast_podcast_downloaded(podcast.clone());
    let refreshed = podcast.clone();
    blocking(move || {
        tracing::debug!("Inserting podcast episodes of {}", refreshed.name);
        match feeds.refresh_episodes(&refreshed) {
            Ok(episodes) => {
                ui.broadcast_added_podcast_episodes(&refreshed, episodes);
                PodcastService::announce_refreshed(&refreshed, &bus);
            }
            // The podcast is added; the next refresh tries again.
            Err(e) => tracing::error!(
                "Error inserting podcast episodes for {}: {e}",
                refreshed.name
            ),
        }
        Ok(())
    })
    .await?;
    Ok(podcast)
}

/// Adds a podcast from iTunes.
pub async fn subscribe_itunes(
    bus: Arc<EventBus>,
    ui: ChatServerHandle,
    feeds: Arc<FeedPipeline>,
    collection_id: i32,
    added_by: Option<Uuid>,
) -> Result<PodcastEntity, CustomError> {
    let directory = feeds.clone();
    let request = blocking(move || directory.directories().itunes(collection_id)).await?;
    subscribe(
        bus,
        ui,
        feeds,
        SubscribeRequest {
            added_by,
            ..request
        },
    )
    .await
}

/// Adds a podcast from Podindex.
pub async fn subscribe_podindex(
    bus: Arc<EventBus>,
    ui: ChatServerHandle,
    feeds: Arc<FeedPipeline>,
    feed_id: i32,
    added_by: Option<Uuid>,
) -> Result<PodcastEntity, CustomError> {
    let directory = feeds.clone();
    let request = blocking(move || directory.directories().podindex(feed_id)).await?;
    subscribe(
        bus,
        ui,
        feeds,
        SubscribeRequest {
            added_by,
            ..request
        },
    )
    .await
}
