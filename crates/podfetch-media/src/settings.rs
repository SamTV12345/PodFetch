//! The settings the media library works by, resolved for one podcast.

use crate::naming::NamingRules;
use crate::nfo::NfoFormat;
use common_infrastructure::error::CustomError;
use common_infrastructure::ytdlp::DownloadQuality;

/// The download, naming and file rules in effect for one podcast: the
/// podcast's own settings where they override the instance-wide ones.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct MediaSettings {
    pub naming: NamingRules,
    /// Name episode files after the enclosure's file name.
    pub use_existing_filename: bool,
    /// Put episode files straight into the podcast directory.
    pub direct_paths: bool,
    pub auto_transcode_opus: bool,
    /// Bring every episode to the same loudness.
    pub normalize_loudness: bool,
    /// Keep only the podcast's cover, no per-episode images.
    pub use_one_cover: bool,
    /// Prefix titles in the files with the episode number.
    pub numbering: bool,
    /// The number the podcast's oldest episode gets.
    pub first_episode_number: usize,
    /// Base name of the podcast's cover file.
    pub cover_filename: String,
    pub nfo_format: NfoFormat,
    /// Download new episodes on their own.
    pub auto_download: bool,
    /// How many of the latest episodes auto-download keeps on disk.
    pub prefill: i32,
    /// What of a YouTube video is downloaded.
    pub download_quality: DownloadQuality,
    /// The `User-Agent` the podcast's host gets to see.
    pub user_agent: String,
}

/// Port to the settings.
pub trait MediaSettingsSource: Send + Sync {
    fn for_podcast(&self, podcast_id: &str) -> Result<MediaSettings, CustomError>;
    /// How many downloads may run at once, instance-wide.
    fn max_parallel_downloads(&self) -> Result<usize, CustomError>;
}
