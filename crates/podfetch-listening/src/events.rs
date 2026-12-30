//! Events of the listening context.

use podfetch_events::Event;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// A user played episodes to the end, or marked them as played. Published
/// when that happens, not again while a finished episode stays finished.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EpisodesFinished {
    pub user_id: Uuid,
    /// Ids of the episodes in the catalog.
    pub episode_ids: Vec<Uuid>,
}

impl Event for EpisodesFinished {
    const TYPE: &'static str = "listening.episodes_finished";

    fn aggregate_id(&self) -> String {
        self.user_id.to_string()
    }
}
