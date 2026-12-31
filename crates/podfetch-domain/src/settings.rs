use std::fmt::{Display, Formatter};
use std::str::FromStr;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Setting {
    pub id: Uuid,
    /// Instance-wide default for prefixing the embedded episode title with its
    /// position (`{index} - {name}`). Acts as a fallback that is OR-ed with the
    /// per-podcast `episode_numbering` flag, mirroring `auto_download`.
    pub episode_numbering: bool,
    pub auto_download: bool,
    pub auto_update: bool,
    pub auto_cleanup: bool,
    pub auto_cleanup_days: i32,
    pub podcast_prefill: i32,
    pub replace_invalid_characters: bool,
    pub use_existing_filename: bool,
    pub replacement_strategy: String,
    pub episode_format: String,
    pub podcast_format: String,
    pub direct_paths: bool,
    pub auto_transcode_opus: bool,
    pub use_one_cover_for_all_episodes: bool,
    /// Maximum number of episodes downloaded in parallel. Because Opus
    /// transcoding runs inline per download, this also bounds the number of
    /// simultaneous transcodes. Clamped to at least 1 at the read site.
    pub max_parallel_downloads: i32,
    /// Enable SponsorBlock for this instance.
    pub sponsorblock_enabled: bool,
    /// Jellyfin/Kodi NFO format: "off" | "tvshow" | "album".
    pub nfo_format: String,
    /// Base name of the podcast cover file (default "image").
    pub cover_filename: String,
    /// How often feeds are checked, in minutes; None: the `POLLING_INTERVAL`
    /// environment variable.
    pub polling_interval: Option<i32>,
    /// Bring newly downloaded episodes to the same loudness.
    pub normalize_loudness: bool,
    /// The number the oldest episode of a podcast gets.
    pub first_episode_number: i32,
    /// The `User-Agent` sent to podcast hosts; None: a current browser's.
    pub user_agent: Option<String>,
}

#[derive(Clone)]
pub struct UpdateNameSettings {
    pub use_existing_filename: bool,
    pub replace_invalid_characters: bool,
    pub replacement_strategy: ReplacementStrategy,
    pub episode_format: String,
    pub podcast_format: String,
    pub direct_paths: bool,
}

impl UpdateNameSettings {
    pub fn apply_to(&self, setting: &mut Setting) {
        setting.replace_invalid_characters = self.replace_invalid_characters;
        setting.use_existing_filename = self.use_existing_filename;
        setting.direct_paths = self.direct_paths;
        setting.replacement_strategy = self.replacement_strategy.to_string();
        setting.episode_format = self.episode_format.clone();
        setting.podcast_format = self.podcast_format.clone();
    }
}

#[derive(Clone)]
pub enum ReplacementStrategy {
    ReplaceWithDashAndUnderscore,
    Remove,
    ReplaceWithDash,
}

impl Display for ReplacementStrategy {
    fn fmt(&self, f: &mut Formatter<'_>) -> std::fmt::Result {
        let value = match self {
            ReplacementStrategy::ReplaceWithDashAndUnderscore => "replace-with-dash-and-underscore",
            ReplacementStrategy::Remove => "remove",
            ReplacementStrategy::ReplaceWithDash => "replace-with-dash",
        };
        write!(f, "{value}")
    }
}

impl FromStr for ReplacementStrategy {
    type Err = ();

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "replace-with-dash-and-underscore" => {
                Ok(ReplacementStrategy::ReplaceWithDashAndUnderscore)
            }
            "remove" => Ok(ReplacementStrategy::Remove),
            "replace-with-dash" => Ok(ReplacementStrategy::ReplaceWithDash),
            _ => Err(()),
        }
    }
}

pub trait SettingRepository: Send + Sync {
    type Error;

    fn get_settings(&self) -> Result<Option<Setting>, Self::Error>;
    fn update_settings(&self, setting: Setting) -> Result<Setting, Self::Error>;
    fn insert_default_settings(&self) -> Result<(), Self::Error>;
}
