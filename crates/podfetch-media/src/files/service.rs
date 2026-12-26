use super::domain::{EpisodeFile, EpisodeFileRepository, FileSelection};
use chrono::NaiveDateTime;
use common_infrastructure::error::CustomError;
use std::sync::Arc;

pub struct EpisodeFileService {
    repository: Arc<dyn EpisodeFileRepository>,
}

impl EpisodeFileService {
    pub fn new(repository: Arc<dyn EpisodeFileRepository>) -> Self {
        Self { repository }
    }

    /// The file state of the episode; empty if it was never downloaded.
    pub fn file(&self, episode_id: &str) -> Result<EpisodeFile, CustomError> {
        Ok(self
            .repository
            .find(episode_id)?
            .unwrap_or_else(|| EpisodeFile::none(episode_id)))
    }

    /// The file states of these episodes, by episode id; episodes never
    /// downloaded get an empty one.
    pub fn files_of(
        &self,
        episode_ids: &[String],
    ) -> Result<std::collections::HashMap<String, EpisodeFile>, CustomError> {
        let mut files: std::collections::HashMap<String, EpisodeFile> = self
            .repository
            .find_many(episode_ids)?
            .into_iter()
            .map(|file| (file.episode_id.clone(), file))
            .collect();
        for id in episode_ids {
            files
                .entry(id.clone())
                .or_insert_with(|| EpisodeFile::none(id));
        }
        Ok(files)
    }

    /// The file whose audio or image is stored at `path`.
    pub fn file_at(&self, path: &str) -> Result<Option<EpisodeFile>, CustomError> {
        self.repository.find_by_path(path)
    }

    /// The episodes whose audio is stored below `directory`, with its path.
    pub fn audio_below(&self, directory: &str) -> Result<Vec<(String, String)>, CustomError> {
        self.repository.audio_below(directory)
    }

    /// The ids of the episodes whose files are selected.
    pub fn select(&self, selection: &FileSelection) -> Result<Vec<String>, CustomError> {
        self.repository.select(selection)
    }

    /// Records where the downloaded audio file and its image ended up. No
    /// image clears the stored one.
    pub fn set_paths(
        &self,
        episode_id: &str,
        image_path: Option<&str>,
        episode_path: &str,
    ) -> Result<(), CustomError> {
        self.repository.modify(episode_id, &mut |file| {
            file.file_episode_path = Some(episode_path.to_string());
            file.file_image_path = image_path.map(str::to_string);
        })
    }

    /// Records that the episode was downloaded to `location` at `time`.
    pub fn record_download(
        &self,
        episode_id: &str,
        location: Option<String>,
        time: NaiveDateTime,
    ) -> Result<(), CustomError> {
        self.repository.modify(episode_id, &mut |file| {
            file.download_location.clone_from(&location);
            file.download_time = Some(time);
        })
    }

    /// Forgets the download (the file is gone). Keeps whether the user
    /// deleted it.
    pub fn clear_download(&self, episode_id: &str) -> Result<(), CustomError> {
        self.repository.modify(episode_id, &mut |file| {
            *file = EpisodeFile {
                deleted: file.deleted,
                ..EpisodeFile::none(episode_id)
            };
        })
    }

    /// Forgets the file state of episodes that leave the catalog.
    pub fn forget(&self, episode_ids: &[String]) -> Result<(), CustomError> {
        self.repository.forget(episode_ids)
    }

    /// Marks the file as deleted by the user, or lifts that mark.
    pub fn set_deleted(&self, episode_id: &str, deleted: bool) -> Result<(), CustomError> {
        self.repository
            .modify(episode_id, &mut |file| file.deleted = deleted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::sync::Mutex;

    #[derive(Default)]
    struct MemoryRepository(Mutex<HashMap<String, EpisodeFile>>);

    impl EpisodeFileRepository for MemoryRepository {
        fn find(&self, episode_id: &str) -> Result<Option<EpisodeFile>, CustomError> {
            Ok(self.0.lock().unwrap().get(episode_id).cloned())
        }

        fn find_many(&self, ids: &[String]) -> Result<Vec<EpisodeFile>, CustomError> {
            let files = self.0.lock().unwrap();
            Ok(ids.iter().filter_map(|id| files.get(id).cloned()).collect())
        }

        fn find_by_path(&self, path: &str) -> Result<Option<EpisodeFile>, CustomError> {
            Ok(self
                .0
                .lock()
                .unwrap()
                .values()
                .find(|f| {
                    f.file_episode_path.as_deref() == Some(path)
                        || f.file_image_path.as_deref() == Some(path)
                })
                .cloned())
        }

        fn audio_below(&self, _: &str) -> Result<Vec<(String, String)>, CustomError> {
            unreachable!("not used by these tests")
        }

        fn select(&self, selection: &FileSelection) -> Result<Vec<String>, CustomError> {
            let mut ids: Vec<String> = self
                .0
                .lock()
                .unwrap()
                .values()
                .filter(|f| selection.matches(f))
                .map(|f| f.episode_id.clone())
                .collect();
            ids.sort();
            if let FileSelection::WithFileAfter { limit, .. } = selection {
                ids.truncate(usize::try_from(*limit).unwrap_or(0));
            }
            Ok(ids)
        }

        fn modify(
            &self,
            episode_id: &str,
            change: &mut dyn FnMut(&mut EpisodeFile),
        ) -> Result<(), CustomError> {
            let mut files = self.0.lock().unwrap();
            let mut file = files
                .get(episode_id)
                .cloned()
                .unwrap_or_else(|| EpisodeFile::none(episode_id));
            change(&mut file);
            if file.is_empty() {
                files.remove(episode_id);
            } else {
                files.insert(episode_id.to_string(), file);
            }
            Ok(())
        }

        fn forget(&self, episode_ids: &[String]) -> Result<(), CustomError> {
            let mut files = self.0.lock().unwrap();
            for id in episode_ids {
                files.remove(id);
            }
            Ok(())
        }
    }

    fn service() -> (EpisodeFileService, Arc<MemoryRepository>) {
        let repository = Arc::new(MemoryRepository::default());
        (EpisodeFileService::new(repository.clone()), repository)
    }

    fn time() -> NaiveDateTime {
        chrono::DateTime::from_timestamp(1_780_000_000, 0)
            .unwrap()
            .naive_utc()
    }

    #[test]
    fn an_unknown_episode_has_no_file() {
        let (service, _) = service();
        assert_eq!(service.file("e1").unwrap(), EpisodeFile::none("e1"));
    }

    #[test]
    fn a_download_records_paths_location_and_time() {
        let (service, _) = service();
        service
            .set_paths("e1", Some("p/image.jpg"), "p/podcast.mp3")
            .unwrap();
        service
            .record_download("e1", Some("Local".into()), time())
            .unwrap();

        let file = service.file("e1").unwrap();
        assert_eq!(file.file_episode_path.as_deref(), Some("p/podcast.mp3"));
        assert_eq!(file.file_image_path.as_deref(), Some("p/image.jpg"));
        assert_eq!(file.download_location.as_deref(), Some("Local"));
        assert_eq!(file.download_time, Some(time()));
        assert!(!file.deleted);
    }

    #[test]
    fn setting_paths_without_image_clears_the_image() {
        let (service, _) = service();
        service.set_paths("e1", Some("image.jpg"), "a.mp3").unwrap();
        service.set_paths("e1", None, "a.opus").unwrap();

        let file = service.file("e1").unwrap();
        assert_eq!(file.file_episode_path.as_deref(), Some("a.opus"));
        assert_eq!(file.file_image_path, None);
    }

    #[test]
    fn clearing_a_download_keeps_the_deleted_mark() {
        let (service, repository) = service();
        service.set_paths("e1", Some("image.jpg"), "a.mp3").unwrap();
        service.record_download("e1", None, time()).unwrap();
        service.set_deleted("e1", true).unwrap();

        service.clear_download("e1").unwrap();

        assert_eq!(
            service.file("e1").unwrap(),
            EpisodeFile {
                deleted: true,
                ..EpisodeFile::none("e1")
            }
        );

        // Lifting the mark leaves nothing to store.
        service.set_deleted("e1", false).unwrap();
        assert!(repository.0.lock().unwrap().is_empty());
    }
}
