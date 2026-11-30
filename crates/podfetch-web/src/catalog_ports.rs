//! The ports other contexts declare towards the catalog, answered through
//! the catalog's API (translation at the boundary), and the catalog's
//! services for code without injected dependencies.

use common_infrastructure::error::CustomError;
use podfetch_catalog::api::CatalogApi;
use std::collections::HashMap;
use std::sync::Arc;
use uuid::Uuid;

/// Feed URL ↔ podcast lookups for the library and gPodder sync.
pub struct CatalogFeeds(pub Arc<dyn CatalogApi>);

impl podfetch_library::handlers::FeedResolver for CatalogFeeds {
    fn podcasts_by_feed(&self, feeds: &[String]) -> Result<HashMap<String, Uuid>, CustomError> {
        let mut found = HashMap::new();
        for feed in feeds {
            if let Some(podcast) = self.0.podcast_by_feed(feed)? {
                found.insert(feed.clone(), podcast.id);
            }
        }
        Ok(found)
    }
}

impl podfetch_gpodder::handlers::PodcastFeeds for CatalogFeeds {
    fn feed_of(&self, podcast_id: Uuid) -> Result<Option<String>, CustomError> {
        Ok(self.0.podcast(podcast_id)?.map(|podcast| podcast.rssfeed))
    }
}

/// The feed refresh for code without injected dependencies (the static
/// episode use case, until it moves into the catalog crate).
pub fn feed_sync() -> podfetch_catalog::feed::FeedSync {
    podfetch_catalog::feed::FeedSync::new(
        podfetch_persistence::db::database(),
        Arc::new(podfetch_catalog::feed::HttpFeedFetcher::new(Arc::new(
            common_infrastructure::runtime::ENVIRONMENT_SERVICE.clone(),
        ))),
    )
}

/// Refreshes the podcast from its feed (the catalog's `FeedSync`) and
/// hands on what the other contexts need from it: the feed transcript
/// tags to the transcripts, a newly found cover to the media library.
/// Returns the new episodes.
pub fn refresh_episodes(
    podcast: &podfetch_catalog::persistence::podcast::PodcastEntity,
) -> Result<Vec<crate::episodes::PodcastEpisodeEntity>, CustomError> {
    let report = feed_sync().sync(&podcast.clone().into())?;
    if let Some(cover) = report.new_cover {
        schedule_podcast_cover_download(podcast, cover);
    }
    let transcripts = crate::services::transcript::service::TranscriptService::default_service();
    for (episode_id, tags) in &report.transcripts {
        let tags: Vec<crate::services::transcript::service::FeedTranscriptTag> = tags
            .iter()
            .map(
                |tag| crate::services::transcript::service::FeedTranscriptTag {
                    url: tag.url.clone(),
                    mime_type: tag.mime_type.clone(),
                    language: tag.language.clone(),
                },
            )
            .collect();
        // Feed refresh must never fail because of transcripts.
        if let Err(err) = transcripts.upsert_from_feed(*episode_id, &tags) {
            tracing::error!(
                "Failed to upsert feed transcript tags for episode {episode_id}: {err:?}"
            );
        }
    }
    crate::episodes::with_files(report.inserted)
}

fn schedule_podcast_cover_download(
    podcast: &podfetch_catalog::persistence::podcast::PodcastEntity,
    image_url: String,
) {
    let Ok(runtime) = tokio::runtime::Handle::try_current() else {
        return;
    };
    let directory_name = podcast.directory_name.clone();
    let directory_id = podcast.directory_id.clone();
    let cover_filename = Uuid::parse_str(&podcast.id).map_or_else(
        |_| crate::settings::default_cover_filename(),
        crate::media::cover_filename,
    );
    let name = podcast.name.clone();
    runtime.spawn(async move {
        tracing::info!("Downloading newly found cover of podcast {name}");
        if let Err(err) = crate::services::file::service::FileService::download_podcast_image(
            &directory_name,
            image_url,
            &directory_id,
            &cover_filename,
        )
        .await
        {
            tracing::warn!("Could not download cover of podcast {name}: {err}");
        }
    });
}
