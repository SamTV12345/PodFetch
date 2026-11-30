//! Episodes as the web layer shows them: the catalog's episode with the
//! media library's file state, composed here. Neither context knows the
//! other's data; the catalog no longer joins `episode_files`.

use common_infrastructure::error::CustomError;
use podfetch_catalog::domain::podcast_episode::PodcastEpisode as CatalogEpisode;
use podfetch_media::files::EpisodeFile;
use uuid::Uuid;

/// A catalog episode with its file state.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PodcastEpisodeEntity {
    pub id: String,
    pub legacy_id: Option<i64>,
    pub podcast_id: String,
    pub episode_id: String,
    pub name: String,
    pub url: String,
    pub date_of_recording: String,
    pub image_url: String,
    pub total_time: i32,
    pub description: String,
    pub download_time: Option<chrono::NaiveDateTime>,
    pub guid: String,
    pub deleted: bool,
    pub file_episode_path: Option<String>,
    pub file_image_path: Option<String>,
    pub episode_numbering_processed: bool,
    pub download_location: Option<String>,
    pub youtube_video_id: Option<String>,
}

impl PodcastEpisodeEntity {
    pub fn is_downloaded(&self) -> bool {
        self.download_location.is_some()
    }

    /// The episode's id as a UUID (nil for an id that isn't one, which
    /// the catalog never stores).
    pub fn uuid(&self) -> Uuid {
        Uuid::parse_str(&self.id).unwrap_or_default()
    }

    /// Where the episode's audio is stored, if anywhere (the location name
    /// when no path was recorded).
    pub fn stored_path(&self) -> Option<String> {
        self.file_episode_path
            .clone()
            .or_else(|| self.download_location.clone())
    }
}

/// The episode with the given file state.
pub fn compose(episode: CatalogEpisode, file: EpisodeFile) -> PodcastEpisodeEntity {
    PodcastEpisodeEntity {
        id: episode.id.to_string(),
        legacy_id: episode.legacy_id,
        podcast_id: episode.podcast_id.to_string(),
        episode_id: episode.episode_id,
        name: episode.name,
        url: episode.url,
        date_of_recording: episode.date_of_recording,
        image_url: episode.image_url,
        total_time: episode.total_time,
        description: episode.description,
        download_time: file.download_time,
        guid: episode.guid,
        deleted: file.deleted,
        file_episode_path: file.file_episode_path,
        file_image_path: file.file_image_path,
        episode_numbering_processed: episode.episode_numbering_processed,
        download_location: file.download_location,
        youtube_video_id: episode.youtube_video_id,
    }
}

/// The episodes with their file states, in the given order. One lookup in
/// the media library for all of them.
pub fn with_files(episodes: Vec<CatalogEpisode>) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
    let ids: Vec<String> = episodes.iter().map(|e| e.id.to_string()).collect();
    let mut files = crate::media::episode_files().files_of(&ids)?;
    Ok(episodes
        .into_iter()
        .map(|episode| {
            let file = files
                .remove(&episode.id.to_string())
                .unwrap_or_else(|| EpisodeFile::none(&episode.id.to_string()));
            compose(episode, file)
        })
        .collect())
}

/// The episode with its file state.
pub fn with_file(episode: CatalogEpisode) -> Result<PodcastEpisodeEntity, CustomError> {
    let file = crate::media::episode_files().file(&episode.id.to_string())?;
    Ok(compose(episode, file))
}

/// Like [`with_file`], for an episode that may not exist.
pub fn maybe_with_file(
    episode: Option<CatalogEpisode>,
) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
    episode.map(with_file).transpose()
}

/// The catalog's part of the episode (for writing catalog columns back).
impl From<&PodcastEpisodeEntity> for CatalogEpisode {
    fn from(entity: &PodcastEpisodeEntity) -> Self {
        Self {
            id: Uuid::parse_str(&entity.id).unwrap_or_default(),
            legacy_id: entity.legacy_id,
            podcast_id: Uuid::parse_str(&entity.podcast_id).unwrap_or_default(),
            episode_id: entity.episode_id.clone(),
            name: entity.name.clone(),
            url: entity.url.clone(),
            date_of_recording: entity.date_of_recording.clone(),
            image_url: entity.image_url.clone(),
            total_time: entity.total_time,
            description: entity.description.clone(),
            guid: entity.guid.clone(),
            episode_numbering_processed: entity.episode_numbering_processed,
            youtube_video_id: entity.youtube_video_id.clone(),
        }
    }
}

impl From<PodcastEpisodeEntity> for CatalogEpisode {
    fn from(entity: PodcastEpisodeEntity) -> Self {
        Self::from(&entity)
    }
}

/// Where the episode's audio is stored, if anywhere (the media library's
/// record; the location name when no path was recorded).
pub fn stored_path(episode_id: Uuid) -> Result<Option<String>, CustomError> {
    let file = crate::media::episode_files().file(&episode_id.to_string())?;
    Ok(file.file_episode_path.or(file.download_location))
}
