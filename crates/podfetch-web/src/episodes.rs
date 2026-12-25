//! Episodes as the web layer shows them: the catalog's episode with the
//! media library's file state, composed here. Neither context knows the
//! other's data; the catalog no longer joins `episode_files`.

use common_infrastructure::db::Database;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use podfetch_catalog::domain::podcast_episode::PodcastEpisode as CatalogEpisode;
use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
use podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository;
use podfetch_identity::api::Principal;
use podfetch_listening::domain::episode::{Episode, EpisodeRepository};
use podfetch_media::files::EpisodeFile;
use podfetch_media::files::{EpisodeFileService, FileSelection};
use std::collections::HashSet;
use std::sync::Arc;
use uuid::Uuid;

/// How many episodes a search returns. A short text can match nearly all of them.
const SEARCH_LIMIT: i64 = 100;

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
    /// The enclosure's type from the feed, e.g. `video/mp4`.
    pub media_type: Option<String>,
}

impl PodcastEpisodeEntity {
    pub fn is_downloaded(&self) -> bool {
        self.download_location.is_some()
    }

    /// Whether the episode is a video: by the feed's enclosure type, or
    /// else by the file's extension.
    pub fn is_video(&self) -> bool {
        is_video(
            self.media_type.as_deref(),
            [self.file_episode_path.as_deref(), Some(self.url.as_str())],
        )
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
        media_type: episode.media_type,
    }
}

const VIDEO_EXTENSIONS: [&str; 4] = ["mp4", "m4v", "mov", "webm"];

/// Whether a media type or one of the file names says video. A stated
/// audio type wins over the extension (`.mp4` is also used for audio).
pub fn is_video<'a>(
    media_type: Option<&str>,
    files: impl IntoIterator<Item = Option<&'a str>>,
) -> bool {
    if let Some(media_type) = media_type.filter(|mime| !mime.is_empty()) {
        return media_type.starts_with("video/");
    }
    files.into_iter().flatten().any(|file| {
        let path = file.split(['?', '#']).next().unwrap_or(file);
        path.rsplit_once('.').is_some_and(|(_, extension)| {
            VIDEO_EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str())
        })
    })
}

/// Percent-encodes the last path segment (the file name) of `url`.
pub fn map_to_local_url(url: &str) -> String {
    match url.rsplit_once('/') {
        Some((base, file)) => format!("{base}/{}", urlencoding::encode(file)),
        None => urlencoding::encode(url).into_owned(),
    }
}

pub fn get_url_file_suffix(url: &str) -> Result<String, std::io::Error> {
    let mut url = url::Url::parse(url).map_err(std::io::Error::other)?;
    url.set_query(None);
    Ok(std::path::Path::new(&String::from(url))
        .extension()
        .unwrap_or(std::ffi::OsStr::new(""))
        .to_string_lossy()
        .into_owned())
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
            media_type: entity.media_type.clone(),
            hidden_reason: None,
        }
    }
}

impl From<PodcastEpisodeEntity> for CatalogEpisode {
    fn from(entity: PodcastEpisodeEntity) -> Self {
        Self::from(&entity)
    }
}

/// The episodes as the web layer shows them: queries on the catalog,
/// composed with the media library's file state.
pub struct Episodes {
    catalog: DieselPodcastEpisodeRepository,
    files: Arc<EpisodeFileService>,
    actions: podfetch_listening::persistence::episode::DieselEpisodeRepository,
    favorites: podfetch_library::services::favorite_podcast_episode::FavoritePodcastEpisodeService,
}

type PodcastEpisodeWithFavorited = Result<
    Vec<(
        PodcastEpisodeEntity,
        Option<podfetch_listening::domain::episode::Episode>,
        Option<podfetch_library::domain::favorite_podcast_episode::FavoritePodcastEpisode>,
    )>,
    CustomError,
>;

pub(crate) fn parse_id(id: &str) -> Result<Uuid, CustomError> {
    Uuid::parse_str(id).map_err(|_| {
        CustomErrorInner::BadRequest(
            format!("'{id}' is not a valid id"),
            common_infrastructure::error::ErrorSeverity::Warning,
        )
        .into()
    })
}

impl Episodes {
    pub fn new(database: Database, files: Arc<EpisodeFileService>) -> Self {
        Self {
            catalog: DieselPodcastEpisodeRepository::new(database.clone()),
            files,
            actions: podfetch_listening::persistence::episode::DieselEpisodeRepository::new(
                database.clone(),
            ),
            favorites:
                podfetch_library::services::favorite_podcast_episode::FavoritePodcastEpisodeService::new(
                    Arc::new(
                        podfetch_library::persistence::FavoritePodcastEpisodeRepositoryImpl::new(
                            database,
                        ),
                    ),
                ),
        }
    }

    /// The episodes with their file states, in the given order; one lookup
    /// in the media library for all of them.
    pub fn with_files(
        &self,
        episodes: Vec<CatalogEpisode>,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.compose(episodes)
    }

    fn compose(
        &self,
        episodes: Vec<CatalogEpisode>,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        let ids: Vec<String> = episodes.iter().map(|e| e.id.to_string()).collect();
        let mut files = self.files.files_of(&ids)?;
        Ok(episodes
            .into_iter()
            .map(|episode| {
                let id = episode.id.to_string();
                let file = files.remove(&id).unwrap_or_else(|| EpisodeFile::none(&id));
                compose(episode, file)
            })
            .collect())
    }

    fn compose_one(
        &self,
        episode: Option<CatalogEpisode>,
    ) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
        episode
            .map(|episode| {
                let file = self.files.file(&episode.id.to_string())?;
                Ok(compose(episode, file))
            })
            .transpose()
    }

    /// The episode's number within its podcast: its position by recording
    /// date, counting from 1.
    pub fn get_track_number_for_episode(
        &self,
        podcast_id: Uuid,
        date_of_recording_to_search: &str,
    ) -> Result<i64, CustomError> {
        let position = self.get_position_of_episode(date_of_recording_to_search, podcast_id)?;
        Ok(i64::try_from(position).unwrap_or(i64::MAX - 1) + 1)
    }
    /// The episode whose audio or image file is stored at `path`.
    pub fn get_podcast_episodes_by_url(
        &self,
        path: &str,
    ) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
        let Some(file) = self.files.file_at(path)? else {
            return Ok(None);
        };
        self.get_podcast_episode_by_internal_id(parse_id(&file.episode_id)?)
    }

    /// The catalog episodes with these ids (ids that aren't valid are
    /// skipped: they can't be in the catalog).
    fn episodes_with_ids(
        &self,
        ids: Vec<String>,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        let ids: Vec<Uuid> = ids
            .iter()
            .filter_map(|id| Uuid::parse_str(id).ok())
            .collect();
        self.catalog
            .find_by_ids(&ids)
            .map_err(CustomError::from)
            .and_then(|episodes| self.compose(episodes))
    }

    pub fn get_podcast_episode_by_internal_id(
        &self,
        podcast_episode_id: Uuid,
    ) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .find_by_id(podcast_episode_id)
            .map_err(CustomError::from)
            .and_then(|episode| self.compose_one(episode))
    }

    /// Resolve an episode by its pre-migration integer id (backwards-compat).
    pub fn get_podcast_episode_by_legacy_id(
        &self,
        legacy_id: i64,
    ) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .find_by_legacy_id(legacy_id)
            .map_err(CustomError::from)
            .and_then(|episode| self.compose_one(episode))
    }

    pub fn get_position_of_episode(
        &self,
        timestamp: &str,
        podcast_id: Uuid,
    ) -> Result<usize, CustomError> {
        self.catalog
            .get_position_of_episode(timestamp, podcast_id)
            .map_err(Into::into)
    }

    pub fn get_total_episode_count(&self, podcast_id: Uuid) -> Result<usize, CustomError> {
        self.catalog
            .get_total_episode_count(podcast_id)
            .map_err(Into::into)
    }

    /// The next 100 episodes with an audio file, in id order, after
    /// `last_podcast_episode_id`.
    pub fn get_nth_page_of_podcast_episodes(
        &self,
        last_podcast_episode_id: Uuid,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        let ids = self.files.select(&FileSelection::WithFileAfter {
            after: Some(last_podcast_episode_id.to_string()),
            limit: 100,
        })?;
        let mut episodes = self.episodes_with_ids(ids)?;
        episodes.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(episodes)
    }

    /// Inbox listing: episodes the user has not triaged yet and hasn't
    /// deleted, newest first, regardless of download state.
    pub fn get_inbox_episodes(
        &self,
        exclude_episode_ids: &[Uuid],
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        let wanted = usize::try_from(limit).unwrap_or(0);
        if wanted == 0 {
            return Ok(Vec::new());
        }
        let deleted: HashSet<String> = self
            .files
            .select(&FileSelection::DeletedByUser)?
            .into_iter()
            .collect();
        // Deleted episodes are left out page by page, so no list of them
        // has to go into the query.
        let mut page = Vec::new();
        let mut cursor = last_date.map(str::to_string);
        loop {
            let batch =
                self.catalog
                    .get_inbox_episodes(exclude_episode_ids, cursor.as_deref(), limit)?;
            let exhausted = batch.len() < wanted;
            cursor = batch
                .last()
                .map(|episode| episode.date_of_recording.clone());
            page.extend(
                batch
                    .into_iter()
                    .filter(|episode| !deleted.contains(&episode.id.to_string())),
            );
            if exhausted || page.len() >= wanted {
                break;
            }
        }
        page.truncate(wanted);
        self.compose(page)
    }

    /// How many episodes the inbox holds: not triaged and not deleted by
    /// the user (the same rules as `get_inbox_episodes`).
    pub fn count_inbox_episodes(&self, exclude_episode_ids: &[Uuid]) -> Result<usize, CustomError> {
        let deleted: HashSet<String> = self
            .files
            .select(&FileSelection::DeletedByUser)?
            .into_iter()
            .collect();
        Ok(self
            .catalog
            .get_inbox_episode_ids(exclude_episode_ids)?
            .iter()
            .filter(|id| !deleted.contains(*id))
            .count())
    }

    /// Archive listing: every downloaded, non-deleted episode, newest first.
    pub fn get_downloaded_episodes_paginated(
        &self,
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        let ids: Vec<Uuid> = self
            .files
            .select(&FileSelection::Downloaded)?
            .iter()
            .filter_map(|id| Uuid::parse_str(id).ok())
            .collect();
        self.catalog
            .get_page_among(&ids, last_date, limit)
            .map_err(CustomError::from)
            .and_then(|episodes| self.compose(episodes))
    }

    pub fn get_podcast_episode_by_id(
        &self,
        id: &str,
    ) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .find_by_episode_id(id)
            .map_err(CustomError::from)
            .and_then(|episode| self.compose_one(episode))
    }

    pub fn get_podcast_episode_by_url(
        &self,
        url: &str,
        podcast_id: Option<Uuid>,
    ) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .find_by_url(url, podcast_id)
            .map_err(CustomError::from)
            .and_then(|episode| self.compose_one(episode))
    }

    /// The catalog ids of the podcast's episodes that some user marked as
    /// favorite.
    pub fn liked_episodes_of_podcast(
        &self,
        podcast_id: Uuid,
    ) -> Result<std::collections::HashSet<String>, CustomError> {
        let mut liked = std::collections::HashSet::new();
        for episode in self.get_episodes_by_podcast_id(podcast_id)? {
            if self.favorites.is_liked_by_someone(parse_id(&episode.id)?)? {
                liked.insert(episode.id);
            }
        }
        Ok(liked)
    }

    /// The best matches among the episodes whose text contains the query, with
    /// their file states.
    pub fn search(&self, query: &str) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        let found = self
            .catalog
            .search_by_text(query, SEARCH_LIMIT)
            .map_err(CustomError::from)?;
        self.compose(found)
    }

    /// The episode with its file state.
    pub fn with_file(&self, episode: CatalogEpisode) -> Result<PodcastEpisodeEntity, CustomError> {
        let file = self.files.file(&episode.id.to_string())?;
        Ok(compose(episode, file))
    }

    /// Where the episode's audio is stored, if anywhere (the media library's
    /// record; the location name when no path was recorded).
    pub fn stored_path(&self, episode_id: Uuid) -> Result<Option<String>, CustomError> {
        let file = self.files.file(&episode_id.to_string())?;
        Ok(file.file_episode_path.or(file.download_location))
    }

    /// One page (75) of a podcast's episodes with the user's latest action
    /// and favorite mark. API composition: episodes from the catalog,
    /// actions from listening, favorites from the library, files from the
    /// media library.
    ///
    /// With `only_unlistened`, heard episodes are skipped; with
    /// `only_downloaded`, episodes without a downloaded file. The catalog is
    /// read in further pages until the page is full, so no exclusion list
    /// has to be sent to the database.
    pub fn get_podcast_episodes_of_podcast(
        &self,
        podcast_id: Uuid,
        last_id: Option<String>,
        only_unlistened: Option<bool>,
        only_downloaded: Option<bool>,
        user: &Principal,
    ) -> PodcastEpisodeWithFavorited {
        const PAGE: i64 = 75;
        let only_unlistened = only_unlistened.unwrap_or(false);
        let only_downloaded = only_downloaded.unwrap_or(false);
        let filtered = only_unlistened || only_downloaded;
        let listener = podfetch_listening::domain::episode::Listener::new(
            user.id.as_uuid(),
            user.username.clone(),
        );
        let actions = &self.actions;
        let mut cursor = last_id;
        let mut page: Vec<(PodcastEpisodeEntity, Option<Episode>)> = Vec::new();
        loop {
            let batch = self
                .catalog
                .get_episodes_page(podcast_id, cursor.as_deref(), PAGE)
                .map_err(CustomError::from)?;
            let exhausted = (batch.len() as i64) < PAGE;
            cursor = batch.last().map(|e| e.date_of_recording.clone());
            let guids: Vec<String> = batch.iter().map(|e| e.guid.clone()).collect();
            let mut latest: std::collections::HashMap<String, Episode> = actions
                .find_latest_by_guids(&listener, &guids)
                .map_err(CustomError::from)?
                .into_iter()
                .filter_map(|action| Some((action.guid.clone()?, action)))
                .collect();
            for episode in self.compose(batch)? {
                let action = latest.remove(&episode.guid);
                if only_unlistened && action.as_ref().is_some_and(Episode::counts_as_heard) {
                    continue;
                }
                if only_downloaded && !episode.is_downloaded() {
                    continue;
                }
                page.push((episode, action));
                if page.len() as i64 == PAGE {
                    break;
                }
            }
            if exhausted || page.len() as i64 == PAGE || !filtered {
                break;
            }
        }

        let episode_ids: Vec<Uuid> = page.iter().map(|(episode, _)| episode.uuid()).collect();
        let mut favorites = self.favorites.favorites_of(user.id.into(), &episode_ids)?;
        let (episodes, actions): (Vec<_>, Vec<_>) = page.into_iter().unzip();
        Ok(episodes
            .into_iter()
            .zip(actions)
            .map(|(episode, action)| {
                let favorite = favorites.remove(&episode.uuid());
                (episode, action, favorite)
            })
            .collect())
    }

    pub fn update_total_time(&self, episode_id: &str, total_time: i32) -> Result<(), CustomError> {
        self.catalog
            .update_total_time(episode_id, total_time)
            .map_err(Into::into)
    }

    /// Applies changed duration limits to the podcast's hidden episodes: those
    /// the limits now allow are shown again. Returns how many changed.
    pub fn apply_duration_limits(
        &self,
        podcast_id: Uuid,
        limits: podfetch_catalog::domain::visibility::DurationLimits,
    ) -> Result<usize, CustomError> {
        podfetch_catalog::feed::duration_filter::reevaluate(&self.catalog, podcast_id, limits)
    }

    /// Deletes the podcast's episodes from the catalog. The other contexts
    /// must have removed their data first (`crate::podcast_removal`).
    pub fn delete_episodes_of_podcast(&self, podcast_id: Uuid) -> Result<(), CustomError> {
        self.catalog
            .delete_by_podcast_id(podcast_id)
            .map_err(Into::into)
    }

    pub fn get_episodes(&self) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .get_all()
            .map_err(CustomError::from)
            .and_then(|episodes| self.compose(episodes))
    }

    /// The podcast's episodes downloaded more than `days` days ago.
    pub fn get_podcast_episodes_older_than_days(
        &self,
        days: i32,
        podcast_id: Uuid,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        let cutoff = chrono::Utc::now().naive_utc() - chrono::Duration::days(i64::from(days));
        let ids = self
            .files
            .select(&FileSelection::DownloadedBefore(cutoff))?;
        let podcast_id = podcast_id.to_string();
        Ok(self
            .episodes_with_ids(ids)?
            .into_iter()
            .filter(|episode| episode.podcast_id == podcast_id)
            .collect())
    }

    pub fn get_episodes_by_podcast_id(
        &self,
        id: Uuid,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .find_by_podcast_id(id)
            .map_err(CustomError::from)
            .and_then(|episodes| self.compose(episodes))
    }

    pub fn get_podcast_episodes_by_podcast_to_k(
        &self,
        top_k: i32,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .get_episodes_by_podcast_to_k(i64::from(top_k))
            .map_err(CustomError::from)
            .and_then(|episodes| self.compose(episodes))
    }

    pub fn update_episode_numbering_processed(
        &self,
        processed: bool,
        episode_id: &str,
    ) -> Result<(), CustomError> {
        self.catalog
            .update_episode_numbering_processed(episode_id, processed)
            .map_err(Into::into)
    }

    pub fn get_podcast_episodes_by_guids(
        &self,
        guids: &[String],
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .find_by_guids(guids)
            .map_err(CustomError::from)
            .and_then(|episodes| self.compose(episodes))
    }

    pub fn get_podcast_episode_by_guid(
        &self,
        guid_to_search: &str,
    ) -> Result<Option<PodcastEpisodeEntity>, CustomError> {
        self.catalog
            .find_by_guid(guid_to_search)
            .map_err(CustomError::from)
            .and_then(|episode| self.compose_one(episode))
    }

    pub fn find_all_downloaded_podcast_episodes(
        &self,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.get_episodes()
    }

    pub fn find_all_downloaded_podcast_episodes_with_top_k(
        &self,
        top_k: i32,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.get_podcast_episodes_by_podcast_to_k(top_k)
    }

    pub fn find_all_downloaded_podcast_episodes_by_podcast_id(
        &self,
        podcast_id: Uuid,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        self.get_episodes_by_podcast_id(podcast_id)
    }
}

#[cfg(test)]
mod tests {

    #[test]
    fn tells_video_by_the_stated_type_or_else_the_extension() {
        use super::is_video;
        assert!(is_video(Some("video/mp4"), [Some("https://x.example/e/1")]));
        // A stated audio type wins over the extension: .mp4 also holds audio.
        assert!(!is_video(
            Some("audio/mp4"),
            [Some("https://x.example/e.mp4")]
        ));
        assert!(is_video(
            None,
            [None, Some("https://x.example/e.M4V?token=1")]
        ));
        assert!(is_video(Some(""), [Some("/podcasts/show/episode.webm")]));
        assert!(!is_video(
            None,
            [
                Some("https://x.example/e.mp3"),
                Some("https://x.example/mp4")
            ]
        ));
    }

    #[test]
    fn local_url_encodes_only_the_file_name() {
        assert_eq!(
            super::map_to_local_url("http://host/podcasts/my show/ep 1.mp3"),
            "http://host/podcasts/my show/ep%201.mp3"
        );
        assert_eq!(super::map_to_local_url("a b"), "a%20b");
    }
}
