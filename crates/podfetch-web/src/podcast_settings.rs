use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq, ToSchema, Default)]
#[serde(rename_all = "camelCase")]
pub struct PodcastSetting {
    pub podcast_id: String,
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
    #[serde(default = "crate::settings::default_nfo_format")]
    pub nfo_format: String,
    #[serde(default = "crate::settings::default_cover_filename")]
    pub cover_filename: String,
    #[serde(default)]
    pub auto_transcribe: bool,
    /// What of a YouTube video is downloaded: `audio`, `video-720`,
    /// `video-1080` or `video-2160`. Defaulted so older clients keep working.
    #[serde(default = "default_download_quality")]
    pub download_quality: String,
    /// How often this podcast's feed is checked, in minutes; null: the
    /// instance-wide interval.
    #[serde(default)]
    pub polling_interval: Option<i32>,
    /// The number this podcast's oldest episode gets; null: the
    /// instance-wide one.
    #[serde(default)]
    pub first_episode_number: Option<i32>,
    /// Episodes shorter than this many seconds are hidden; null: no minimum.
    #[serde(default)]
    pub min_duration_seconds: Option<i32>,
    /// Episodes longer than this many seconds are hidden; null: no maximum.
    #[serde(default)]
    pub max_duration_seconds: Option<i32>,
}

fn default_download_quality() -> String {
    "audio".to_string()
}

impl From<podfetch_domain::podcast_settings::PodcastSetting> for PodcastSetting {
    fn from(value: podfetch_domain::podcast_settings::PodcastSetting) -> Self {
        Self {
            podcast_id: value.podcast_id.to_string(),
            episode_numbering: value.episode_numbering,
            auto_download: value.auto_download,
            auto_update: value.auto_update,
            auto_cleanup: value.auto_cleanup,
            auto_cleanup_days: value.auto_cleanup_days,
            replace_invalid_characters: value.replace_invalid_characters,
            use_existing_filename: value.use_existing_filename,
            replacement_strategy: value.replacement_strategy,
            episode_format: value.episode_format,
            podcast_format: value.podcast_format,
            direct_paths: value.direct_paths,
            activated: value.activated,
            podcast_prefill: value.podcast_prefill,
            use_one_cover_for_all_episodes: value.use_one_cover_for_all_episodes,
            nfo_format: value.nfo_format,
            cover_filename: value.cover_filename,
            auto_transcribe: value.auto_transcribe,
            download_quality: value.download_quality,
            polling_interval: value.polling_interval,
            first_episode_number: value.first_episode_number,
            min_duration_seconds: value.min_duration_seconds,
            max_duration_seconds: value.max_duration_seconds,
        }
    }
}

impl From<PodcastSetting> for podfetch_domain::podcast_settings::PodcastSetting {
    fn from(value: PodcastSetting) -> Self {
        Self {
            podcast_id: Uuid::parse_str(&value.podcast_id).unwrap_or_else(|_| Uuid::nil()),
            episode_numbering: value.episode_numbering,
            auto_download: value.auto_download,
            auto_update: value.auto_update,
            auto_cleanup: value.auto_cleanup,
            auto_cleanup_days: value.auto_cleanup_days,
            replace_invalid_characters: value.replace_invalid_characters,
            use_existing_filename: value.use_existing_filename,
            replacement_strategy: value.replacement_strategy,
            episode_format: value.episode_format,
            podcast_format: value.podcast_format,
            direct_paths: value.direct_paths,
            activated: value.activated,
            podcast_prefill: value.podcast_prefill,
            use_one_cover_for_all_episodes: value.use_one_cover_for_all_episodes,
            nfo_format: value.nfo_format,
            cover_filename: value.cover_filename,
            auto_transcribe: value.auto_transcribe,
            download_quality: value.download_quality,
            polling_interval: value.polling_interval,
            first_episode_number: value.first_episode_number,
            min_duration_seconds: value.min_duration_seconds,
            max_duration_seconds: value.max_duration_seconds,
        }
    }
}
