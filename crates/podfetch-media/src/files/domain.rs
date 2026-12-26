use chrono::NaiveDateTime;
use common_infrastructure::error::CustomError;

/// What the media library knows about the file of one catalog episode.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct EpisodeFile {
    pub episode_id: String,
    pub download_time: Option<NaiveDateTime>,
    pub file_episode_path: Option<String>,
    pub file_image_path: Option<String>,
    /// The storage the file lives on (local or S3).
    pub download_location: Option<String>,
    /// The user deleted the file; it isn't downloaded again on its own.
    pub deleted: bool,
}

impl EpisodeFile {
    /// The state of an episode that was never downloaded.
    pub fn none(episode_id: &str) -> Self {
        Self {
            episode_id: episode_id.to_string(),
            ..Self::default()
        }
    }

    /// Nothing is known about the file: not downloaded, not deleted.
    pub fn is_empty(&self) -> bool {
        self.download_time.is_none()
            && self.file_episode_path.is_none()
            && self.file_image_path.is_none()
            && self.download_location.is_none()
            && !self.deleted
    }
}

/// Which episodes' files to select.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FileSelection {
    /// Downloaded and not deleted by a user.
    Downloaded,
    /// Deleted by a user.
    DeletedByUser,
    /// Downloaded before the given time.
    DownloadedBefore(NaiveDateTime),
    /// With an audio file, in episode id order, after `after` (exclusive)
    /// when given; at most `limit`.
    WithFileAfter { after: Option<String>, limit: i64 },
}

impl FileSelection {
    /// Whether `file` is selected (ignoring the order and limit of
    /// [`FileSelection::WithFileAfter`]).
    pub fn matches(&self, file: &EpisodeFile) -> bool {
        match self {
            Self::Downloaded => file.download_location.is_some() && !file.deleted,
            Self::DeletedByUser => file.deleted,
            Self::DownloadedBefore(cutoff) => file.download_time.is_some_and(|t| t < *cutoff),
            Self::WithFileAfter { after, .. } => {
                file.file_episode_path.is_some()
                    && after.as_ref().is_none_or(|after| file.episode_id > *after)
            }
        }
    }
}

pub trait EpisodeFileRepository: Send + Sync {
    fn find(&self, episode_id: &str) -> Result<Option<EpisodeFile>, CustomError>;

    /// The stored file states of these episodes (episodes without one are
    /// left out).
    fn find_many(&self, episode_ids: &[String]) -> Result<Vec<EpisodeFile>, CustomError>;

    /// The file whose audio or image is stored at `path`.
    fn find_by_path(&self, path: &str) -> Result<Option<EpisodeFile>, CustomError>;

    /// The episodes whose audio is stored below `directory`, with its path.
    fn audio_below(&self, directory: &str) -> Result<Vec<(String, String)>, CustomError>;

    /// The ids of the episodes whose files are selected.
    fn select(&self, selection: &FileSelection) -> Result<Vec<String>, CustomError>;

    /// Applies `change` to the episode's file state in one transaction. A
    /// state left empty is not stored.
    fn modify(
        &self,
        episode_id: &str,
        change: &mut dyn FnMut(&mut EpisodeFile),
    ) -> Result<(), CustomError>;

    /// Forgets the file state of the episodes (they leave the catalog).
    fn forget(&self, episode_ids: &[String]) -> Result<(), CustomError>;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(change: impl FnOnce(&mut EpisodeFile)) -> EpisodeFile {
        let mut file = EpisodeFile::none("e5");
        change(&mut file);
        file
    }

    #[test]
    fn selections_match_by_file_state() {
        let time = chrono::DateTime::from_timestamp(1_000_000, 0)
            .unwrap()
            .naive_utc();
        let downloaded = file(|f| {
            f.download_location = Some("Local".into());
            f.download_time = Some(time);
            f.file_episode_path = Some("/a.mp3".into());
        });
        let deleted = file(|f| {
            f.download_location = Some("Local".into());
            f.deleted = true;
        });

        assert!(FileSelection::Downloaded.matches(&downloaded));
        assert!(!FileSelection::Downloaded.matches(&deleted));
        assert!(FileSelection::DeletedByUser.matches(&deleted));
        assert!(
            FileSelection::DownloadedBefore(time + chrono::Duration::seconds(1))
                .matches(&downloaded)
        );
        assert!(!FileSelection::DownloadedBefore(time).matches(&downloaded));
        let after = |after: &str| FileSelection::WithFileAfter {
            after: Some(after.into()),
            limit: 1,
        };
        assert!(after("e4").matches(&downloaded));
        assert!(!after("e5").matches(&downloaded));
        assert!(!after("e4").matches(&deleted), "no audio file");
    }
}
