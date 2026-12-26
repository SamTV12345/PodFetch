use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PodcastSetting {
    pub podcast_id: Uuid,
    pub episode_numbering: bool,
    pub auto_download: bool,
    pub auto_update: bool,
    pub auto_cleanup: bool,
    pub auto_cleanup_days: i32,
    pub replace_invalid_characters: bool,
    pub use_existing_filename: bool,
    pub replacement_strategy: String,
    pub episode_format: String,
    pub podcast_format: String,
    pub direct_paths: bool,
    pub activated: bool,
    pub podcast_prefill: i32,
    pub use_one_cover_for_all_episodes: bool,
    pub nfo_format: String,
    pub cover_filename: String,
    pub auto_transcribe: bool,
    /// What of a YouTube video is downloaded: `audio`, `video-720`,
    /// `video-1080` or `video-2160`.
    pub download_quality: String,
    /// How often this podcast's feed is checked, in minutes; None: the
    /// instance-wide interval.
    pub polling_interval: Option<i32>,
    /// The number this podcast's oldest episode gets; None: the instance-wide
    /// one.
    pub first_episode_number: Option<i32>,
    /// Episodes shorter than this many seconds are hidden; None: no minimum.
    pub min_duration_seconds: Option<i32>,
    /// Episodes longer than this many seconds are hidden; None: no maximum.
    pub max_duration_seconds: Option<i32>,
}

pub trait PodcastSettingsRepository: Send + Sync {
    type Error;

    fn get_settings(&self, podcast_id: Uuid) -> Result<Option<PodcastSetting>, Self::Error>;
    fn upsert_settings(&self, setting: PodcastSetting) -> Result<PodcastSetting, Self::Error>;
    fn delete_settings(&self, podcast_id: Uuid) -> Result<(), Self::Error>;
}
