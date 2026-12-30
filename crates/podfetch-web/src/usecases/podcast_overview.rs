//! What a list of podcasts shows besides their names: how many episodes the
//! user has not played, and when the newest one came out.
//!
//! API composition over two contexts: the catalog counts the episodes,
//! listening knows which ones the user finished.

use common_infrastructure::db::Database;
use common_infrastructure::error::CustomError;
use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
use podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository;
use podfetch_identity::api::Principal;
use podfetch_listening::domain::episode::{EpisodeRepository, Listener};
use podfetch_listening::persistence::episode::DieselEpisodeRepository;
use serde::Serialize;
use std::collections::HashMap;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PodcastOverview {
    #[schema(value_type = String)]
    pub podcast_id: Uuid,
    /// Episodes the user has not played to the end.
    pub unplayed: i64,
    /// When the newest episode was published.
    pub newest_episode: Option<String>,
}

/// Every podcast that has episodes, for `user`.
pub fn podcast_overview(
    database: &Database,
    user: &Principal,
) -> Result<Vec<PodcastOverview>, CustomError> {
    let catalog = DieselPodcastEpisodeRepository::new(database.clone());
    let finished = DieselEpisodeRepository::new(database.clone())
        .finished_guids(&Listener::new(user.id.as_uuid(), user.username.clone()))
        .map_err(CustomError::from)?;

    let mut played: HashMap<Uuid, i64> = HashMap::new();
    // Chunked to stay below the bind parameter limit.
    for guids in finished.chunks(500) {
        for summary in catalog.summarize(Some(guids)).map_err(CustomError::from)? {
            *played.entry(summary.podcast_id).or_default() += summary.episodes;
        }
    }

    Ok(catalog
        .summarize(None)
        .map_err(CustomError::from)?
        .into_iter()
        .map(|all| PodcastOverview {
            podcast_id: all.podcast_id,
            unplayed: all.episodes - played.get(&all.podcast_id).copied().unwrap_or(0),
            newest_episode: all.newest,
        })
        .collect())
}
