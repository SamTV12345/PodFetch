//! The listening context's ports towards the catalog.

use std::sync::Arc;

/// The catalog side of the statistics' [`PodcastLookup`] port.
pub struct CatalogPodcasts(pub Arc<crate::services::podcast::service::PodcastService>);

impl podfetch_listening::services::stats::PodcastLookup for CatalogPodcasts {
    fn describe(
        &self,
        podcast_ids: &[uuid::Uuid],
    ) -> Result<
        std::collections::HashMap<uuid::Uuid, podfetch_listening::services::stats::PodcastInfo>,
        common_infrastructure::error::CustomError,
    > {
        Ok(self
            .0
            .get_podcasts_by_ids(podcast_ids)?
            .into_iter()
            .filter_map(|podcast| {
                let id = uuid::Uuid::parse_str(&podcast.id).ok()?;
                Some((id, podcast_listening_info(podcast.name, podcast.image_url)))
            })
            .collect())
    }
}

fn podcast_listening_info(
    name: String,
    image_url: String,
) -> podfetch_listening::services::stats::PodcastInfo {
    podfetch_listening::services::stats::PodcastInfo { name, image_url }
}
