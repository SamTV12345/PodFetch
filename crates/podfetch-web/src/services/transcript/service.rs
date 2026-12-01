//! The transcripts context's service (`podfetch_transcripts::service`),
//! wired for the web layer: its ports answered here, its episodes
//! translated from the web layer's.

use crate::episodes::PodcastEpisodeEntity;
use common_infrastructure::runtime::ENVIRONMENT_SERVICE;
use podfetch_persistence::db::database;
use podfetch_transcripts::persistence::{
    PodcastEpisodeTranscriptRepositoryImpl, TranscriptionJobRepositoryImpl,
};
pub use podfetch_transcripts::service::{
    FeedTranscriptTag, PodcastLanguages, ReparseReport, TranscriptEpisode, TranscriptSearchGroup,
    TranscriptService,
};
use std::sync::Arc;
use uuid::Uuid;

/// The language of an episode's podcast, from the catalog.
pub struct CatalogLanguages;

impl PodcastLanguages for CatalogLanguages {
    fn language_of_episode(&self, episode_id: Uuid) -> Option<String> {
        crate::services::podcast::service::podcasts()
            .get_podcast_by_episode_id(episode_id)
            .ok()
            .and_then(|podcast| podcast.language)
    }
}

/// The transcript service for code without injected dependencies.
pub fn default_service() -> TranscriptService {
    TranscriptService::new(
        Arc::new(PodcastEpisodeTranscriptRepositoryImpl::new(database())),
        Arc::new(TranscriptionJobRepositoryImpl::new(database())),
        ENVIRONMENT_SERVICE.default_file_handler.clone(),
        Arc::new(CatalogLanguages),
    )
}

/// The episode as the transcripts see it.
pub fn transcript_episode(episode: &PodcastEpisodeEntity) -> TranscriptEpisode {
    TranscriptEpisode {
        id: episode.uuid(),
        file_episode_path: episode.file_episode_path.clone(),
    }
}
