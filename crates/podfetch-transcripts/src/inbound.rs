//! Events this context reacts to, read in its own terms.
//!
//! The media library publishes them; this context only depends on the
//! event contract (type name and the JSON fields below). Unknown fields are
//! ignored, so the publisher may add fields without breaking this reader.

use podfetch_events::Event;
use serde::{Deserialize, Serialize};

/// An episode file was downloaded.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EpisodeDownloaded {
    /// The catalog's id of the podcast.
    pub podcast_id: String,
    /// The catalog's id of the episode; missing in events stored before
    /// the media library sent it.
    #[serde(default)]
    pub catalog_episode_id: Option<String>,
}

impl Event for EpisodeDownloaded {
    const TYPE: &'static str = "podcast.episode_downloaded";

    fn aggregate_id(&self) -> String {
        self.catalog_episode_id.clone().unwrap_or_default()
    }
}
