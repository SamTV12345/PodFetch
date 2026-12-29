use super::visibility::HiddenReason;
use uuid::Uuid;

/// A podcast episode - technology-agnostic domain entity.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PodcastEpisode {
    pub id: Uuid,
    pub legacy_id: Option<i64>,
    pub podcast_id: Uuid,
    pub episode_id: String,
    pub name: String,
    pub url: String,
    pub date_of_recording: String,
    pub image_url: String,
    pub total_time: i32,
    pub description: String,
    pub guid: String,
    pub episode_numbering_processed: bool,
    pub youtube_video_id: Option<String>,
    /// The enclosure's type from the feed, e.g. `audio/mpeg` or `video/mp4`.
    pub media_type: Option<String>,
    /// Why the episode is left out of listings, feeds and downloads; `None`
    /// for an episode that is shown.
    pub hidden_reason: Option<HiddenReason>,
}

/// Data for creating a new podcast episode.
#[derive(Debug, Clone)]
pub struct NewPodcastEpisode {
    pub podcast_id: Uuid,
    pub episode_id: String,
    pub name: String,
    pub url: String,
    pub date_of_recording: String,
    pub image_url: String,
    pub total_time: i32,
    pub description: String,
    pub guid: String,
    pub youtube_video_id: Option<String>,
    /// The enclosure's type from the feed, e.g. `audio/mpeg` or `video/mp4`.
    pub media_type: Option<String>,
    /// Why the episode is hidden from the start, if it is.
    pub hidden_reason: Option<HiddenReason>,
}

/// Which episodes a cross-podcast listing (the timeline) shows.
#[derive(Debug, Clone, Default)]
pub struct EpisodeFilter {
    /// Only episodes of these podcasts.
    pub podcast_ids: Option<Vec<Uuid>>,
    /// Only these episodes.
    pub episode_ids: Option<Vec<Uuid>>,
}

/// The episodes of a podcast at a glance.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EpisodeSummary {
    pub podcast_id: Uuid,
    pub episodes: i64,
    /// When the newest one was published.
    pub newest: Option<String>,
}

/// Repository trait for PodcastEpisode persistence operations.
pub trait PodcastEpisodeRepository: Send + Sync {
    type Error;

    // Basic CRUD operations
    fn create(&self, episode: NewPodcastEpisode) -> Result<PodcastEpisode, Self::Error>;
    fn find_by_id(&self, id: Uuid) -> Result<Option<PodcastEpisode>, Self::Error>;
    /// Resolve an episode by its pre-migration integer id (backwards-compat for
    /// durable deep links). Returns `None` for rows created after the UUID
    /// migration (which have no `legacy_id`).
    fn find_by_legacy_id(&self, legacy_id: i64) -> Result<Option<PodcastEpisode>, Self::Error>;
    fn find_by_episode_id(&self, episode_id: &str) -> Result<Option<PodcastEpisode>, Self::Error>;
    fn find_by_url(
        &self,
        url: &str,
        podcast_id: Option<Uuid>,
    ) -> Result<Option<PodcastEpisode>, Self::Error>;
    /// The newest episodes across podcasts matching `filter`, older than
    /// `before` (a `date_of_recording`) when given.
    fn find_newest(
        &self,
        filter: &EpisodeFilter,
        before: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error>;

    /// How many episodes match `filter`, restricted to `guids` when given.
    fn count_matching(
        &self,
        filter: &EpisodeFilter,
        guids: Option<&[String]>,
    ) -> Result<i64, Self::Error>;

    /// The shown episodes of each podcast, restricted to `guids` when given.
    /// Podcasts without such an episode are left out.
    fn summarize(&self, guids: Option<&[String]>) -> Result<Vec<EpisodeSummary>, Self::Error>;

    /// At most `limit` episodes whose name or description contains `text`,
    /// upper or lower case. Hits in the name come first, newer ones before
    /// older ones.
    fn search_by_text(&self, text: &str, limit: i64) -> Result<Vec<PodcastEpisode>, Self::Error>;

    /// Episodes with any of the given guids.
    fn find_by_guids(&self, guids: &[String]) -> Result<Vec<PodcastEpisode>, Self::Error>;
    /// The episodes with these ids, in no particular order.
    fn find_by_ids(&self, ids: &[Uuid]) -> Result<Vec<PodcastEpisode>, Self::Error>;
    /// One page of the episodes with these ids, newest first, older than
    /// `last_date` when given.
    fn get_page_among(
        &self,
        ids: &[Uuid],
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error>;
    fn find_by_guid(&self, guid: &str) -> Result<Option<PodcastEpisode>, Self::Error>;
    /// The podcast's shown episodes; hidden ones are left out.
    fn find_by_podcast_id(&self, podcast_id: Uuid) -> Result<Vec<PodcastEpisode>, Self::Error>;
    /// The podcast's hidden episodes, whatever the reason.
    fn find_hidden_by_podcast_id(
        &self,
        podcast_id: Uuid,
    ) -> Result<Vec<PodcastEpisode>, Self::Error>;
    /// Hides the episode for `reason`, or shows it again with `None`.
    fn set_hidden_reason(&self, id: Uuid, reason: Option<HiddenReason>) -> Result<(), Self::Error>;
    fn update(&self, episode: &PodcastEpisode) -> Result<(), Self::Error>;
    fn delete(&self, id: Uuid) -> Result<(), Self::Error>;
    fn delete_by_podcast_id(&self, podcast_id: Uuid) -> Result<(), Self::Error>;

    // Query by URL with LIKE pattern matching
    fn query_by_url_like(&self, url_pattern: &str) -> Result<Option<PodcastEpisode>, Self::Error>;

    /// One page of a podcast's episodes, newest first, older than
    /// `last_date` when given.
    fn get_episodes_page(
        &self,
        podcast_id: Uuid,
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error>;

    // Get position of episode in podcast (count of episodes with date <= given date)
    fn get_position_of_episode(
        &self,
        timestamp: &str,
        podcast_id: Uuid,
    ) -> Result<usize, Self::Error>;

    // Get total episode count for a podcast (for auto-padding episode numbers)
    fn get_total_episode_count(&self, podcast_id: Uuid) -> Result<usize, Self::Error>;

    // Get last N episodes by date
    fn get_last_n_episodes(
        &self,
        podcast_id: Uuid,
        n: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error>;

    // Get all episodes
    fn get_all(&self) -> Result<Vec<PodcastEpisode>, Self::Error>;

    /// Inbox query: episodes whose id is **not** in `exclude_episode_ids`
    /// (the episodes the user has already triaged), newest first —
    /// regardless of file state; the media library's "deleted" is the
    /// caller's to filter. `last_date` is an exclusive
    /// `date_of_recording` cursor for keyset pagination.
    fn get_inbox_episodes(
        &self,
        exclude_episode_ids: &[Uuid],
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error>;

    /// The ids of every episode whose id is **not** in `exclude_episode_ids`:
    /// the whole inbox, for counting it. Only the ids are read.
    fn get_inbox_episode_ids(
        &self,
        exclude_episode_ids: &[Uuid],
    ) -> Result<Vec<String>, Self::Error>;

    // Get top K episodes per podcast (latest K per podcast)
    fn get_episodes_by_podcast_to_k(&self, top_k: i64) -> Result<Vec<PodcastEpisode>, Self::Error>;

    // Update methods. The file state belongs to the media library and is
    // written there (`podfetch_media::files`).
    fn update_guid(&self, episode_id: &str, guid: &str) -> Result<(), Self::Error>;

    fn update_total_time(&self, episode_id: &str, total_time: i32) -> Result<(), Self::Error>;

    fn update_episode_numbering_processed(
        &self,
        episode_id: &str,
        processed: bool,
    ) -> Result<(), Self::Error>;
}
