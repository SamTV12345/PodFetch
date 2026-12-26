use chrono::NaiveDateTime;
use common_infrastructure::error::CustomError;
use podfetch_kernel::UserId;

/// A stretch of an episode SponsorBlock marks as skippable.
#[derive(Debug, Clone, PartialEq)]
pub struct SponsorSegment {
    /// SponsorBlock's id of the segment.
    pub uuid: String,
    pub category: String,
    pub action_type: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub votes: i32,
    pub locked: bool,
    /// The episode's length differs from the video SponsorBlock measured,
    /// so the segment may be off.
    pub duration_mismatch: bool,
    pub fetched_at: NaiveDateTime,
}

/// An ad someone marked in a transcript of the podcast.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarkedAd {
    pub id: String,
    pub podcast_id: String,
    /// What is said in it; finds the ad in the podcast's other episodes.
    pub text: String,
    pub created_at: NaiveDateTime,
}

/// Which segments a user wants the player to skip.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SkipPreferences {
    pub enabled: bool,
    pub skip_sponsor: bool,
    pub skip_selfpromo: bool,
    pub skip_interaction: bool,
    pub skip_intro: bool,
    pub skip_outro: bool,
    pub skip_preview: bool,
    pub skip_filler: bool,
    pub skip_music_offtopic: bool,
    /// Ads PodFetch finds itself, in chapters and transcripts of any podcast.
    pub skip_detected_ads: bool,
}

impl Default for SkipPreferences {
    /// What a user gets before saving preferences. Matches the column
    /// defaults of the `2026-06-05-120000_sponsorblock` and
    /// `2026-12-10-180000_skip_detected_ads` migrations: enabled, skipping
    /// sponsors, self-promotion and the ads PodFetch detects.
    fn default() -> Self {
        Self {
            enabled: true,
            skip_sponsor: true,
            skip_selfpromo: true,
            skip_interaction: false,
            skip_intro: false,
            skip_outro: false,
            skip_preview: false,
            skip_filler: false,
            skip_music_offtopic: false,
            skip_detected_ads: true,
        }
    }
}

pub trait SponsorblockRepository: Send + Sync {
    /// Replaces all stored segments of the episode with `segments`.
    fn replace_segments(
        &self,
        episode_id: &str,
        segments: &[SponsorSegment],
    ) -> Result<(), CustomError>;
    /// Forgets the segments of the episodes (they leave the catalog).
    fn forget_segments(&self, episode_ids: &[String]) -> Result<(), CustomError>;
    /// The episode's segments, ordered by start.
    fn segments(&self, episode_id: &str) -> Result<Vec<SponsorSegment>, CustomError>;
    fn preferences(&self, user_id: UserId) -> Result<Option<SkipPreferences>, CustomError>;
    fn save_preferences(
        &self,
        user_id: UserId,
        preferences: &SkipPreferences,
    ) -> Result<(), CustomError>;
    fn delete_preferences(&self, user_id: UserId) -> Result<(), CustomError>;
    fn add_marked_ad(&self, ad: &MarkedAd) -> Result<(), CustomError>;
    /// The ads marked in the podcast, oldest first.
    fn marked_ads(&self, podcast_id: &str) -> Result<Vec<MarkedAd>, CustomError>;
    /// Whether there was one with this id.
    fn delete_marked_ad(&self, id: &str) -> Result<bool, CustomError>;
    /// Forgets the podcast's marked ads (it leaves the catalog).
    fn forget_marked_ads(&self, podcast_id: &str) -> Result<(), CustomError>;
}
