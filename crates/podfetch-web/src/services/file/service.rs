use podfetch_catalog::persistence::podcast::PodcastEntity as Podcast;

use std::path::Path;

use crate::podcast_settings::PodcastSetting;
use crate::services::settings::service::SettingsService;
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use common_infrastructure::http::get_sync_client;
use common_infrastructure::rss::RSSFeedParser;
use podfetch_media::naming::{NamingRules, Replacement};
use podfetch_storage::FileHandleWrapper;
use podfetch_storage::FileRequest;
use podfetch_storage::{FileType, build_podcast_image_paths, determine_file_extension};
use rss::Channel;
use tokio::task::spawn_blocking;

/// Files of a podcast, see [`FileService::collect_podcast_files`].
pub struct PodcastFiles {
    pub podcast: podfetch_storage::PodcastFileInfo,
    pub episodes: Vec<podfetch_storage::EpisodeFileInfo>,
}

#[derive(Clone)]
pub struct FileService {}

impl FileService {
    /// Whether the podcast's own cover is on disk already (its stored image
    /// URL is a local path that exists).
    pub fn check_if_podcast_main_image_downloaded(
        podcasts: &crate::services::podcast::service::PodcastService,
        podcast_id: &str,
    ) -> bool {
        let podcast = podcasts
            .get_podcast_by_directory_id(podcast_id)
            .unwrap_or_else(|e| {
                tracing::error!("Could not load podcast {podcast_id}: {e}");
                None
            });
        match podcast {
            Some(podcast) => {
                if !podcast.image_url.contains("http") {
                    return Path::new(&podcast.image_url).exists();
                }
            }
            None => {
                return false;
            }
        }
        false
    }

    pub fn create_podcast_root_directory_exists(
        environment: &common_infrastructure::config::EnvironmentService,
    ) -> Result<(), CustomError> {
        if !FileHandleWrapper::from_environment(environment).path_exists(
            &environment.default_podfetch_folder.clone(),
            FileRequest::Directory,
            &environment.default_file_handler,
        ) {
            return FileHandleWrapper::from_environment(environment).create_dir(
                &environment.default_podfetch_folder.clone(),
                &environment.default_file_handler,
            );
        }

        Ok(())
    }

    /// Makes the directory for a podcast about to be added and returns its
    /// name. `directory_id_known`: a podcast with the same directory id is
    /// in the catalog, so an existing directory of the same name is its own.
    pub fn create_podcast_directory(
        environment: &common_infrastructure::config::EnvironmentService,
        settings: &SettingsService,
        channel: &Channel,
        directory_id_known: bool,
    ) -> Result<String, CustomError> {
        let escaped_title = prepare_podcast_title_to_directory(settings, channel)?;
        let escaped_path = format!("podcasts/{escaped_title}");

        if !FileHandleWrapper::from_environment(environment).path_exists(
            &escaped_path,
            FileRequest::Directory,
            &environment.default_file_handler,
        ) {
            FileHandleWrapper::from_environment(environment)
                .create_dir(&escaped_path, &environment.default_file_handler)?;
            return Ok(escaped_path);
        }
        if directory_id_known {
            return Ok(escaped_path);
        }
        // Another podcast of the same name: number this one's directory.
        let mut i = 1;
        while Path::new(&format!("podcasts/{escaped_title}-{i}")).exists() {
            i += 1;
        }
        let numbered = format!("podcasts/{escaped_title}-{i}");
        FileHandleWrapper::from_environment(environment)
            .create_dir(&numbered, &environment.default_file_handler)?;
        Ok(numbered)
    }

    /// Download the podcast's main image to `<podcast_path>/<cover_filename>.<ext>`.
    ///
    /// `directory_id` is the podcast's feed/track id (`podcasts.directory_id`),
    /// which is what the image URL is stored by - not the podcast UUID.
    pub async fn download_podcast_image(
        environment: &common_infrastructure::config::EnvironmentService,
        user_agent: &str,
        podcasts: &crate::services::podcast::service::PodcastService,
        podcast_path: &str,
        image_url: String,
        directory_id: &str,
        cover_filename: &str,
    ) -> Result<(), CustomError> {
        let mut image_suffix = if common_infrastructure::runtime::is_default_image_url(&image_url) {
            podfetch_media::images::default_image()
        } else {
            let image_url_cloned = image_url.clone();
            let client = get_sync_client(environment).user_agent(user_agent);
            podfetch_media::images::fetch_with_suffix_async(
                environment,
                user_agent,
                spawn_blocking(move || {
                    let client = client.build().unwrap_or_default();
                    determine_file_extension(&image_url_cloned, &client, FileType::Image)
                })
                .await
                .map_err(|e| {
                    tracing::error!("Determining the image type panicked: {e}");
                    CustomError::from(CustomErrorInner::Unknown(ErrorSeverity::Error))
                })?,
                &image_url,
            )
            .await?
        };

        let file_path = build_podcast_image_paths(
            podcast_path,
            &image_suffix.0,
            cover_filename,
            crate::episodes::map_to_local_url,
        );
        FileHandleWrapper::from_environment(environment)
            .write_file_async(
                &file_path.0,
                image_suffix.1.as_mut_slice(),
                &environment.default_file_handler,
            )
            .await?;
        podcasts.update_podcast_image(
            directory_id,
            &file_path.1,
            &environment.default_file_handler.to_string(),
        )?;
        Ok(())
    }

    /// Everything needed to delete a podcast's files later, collected while
    /// its episodes are still in the database.
    pub fn collect_podcast_files(
        episodes: &crate::episodes::Episodes,
        podcast: &Podcast,
    ) -> PodcastFiles {
        let podcast_uuid = uuid::Uuid::parse_str(&podcast.id).unwrap_or_else(|_| uuid::Uuid::nil());
        let episodes = episodes
            .get_episodes_by_podcast_id(podcast_uuid)
            .unwrap_or_default();
        let episodes = episodes
            .iter()
            .map(|e| podfetch_storage::EpisodeFileInfo {
                download_location: e.download_location.clone(),
                file_image_path: e.file_image_path.clone(),
                file_episode_path: e.file_episode_path.clone(),
            })
            .collect();
        let podcast = podfetch_storage::PodcastFileInfo {
            // `id` is unused by the storage layer's directory removal; the
            // podcast is identified by `directory_name`. The storage DTO still
            // types it as i32, so pass a placeholder now that ids are UUIDs.
            id: 0,
            image_url: podcast.image_url.clone(),
            directory_name: podcast.directory_name.clone(),
            download_location: podcast.download_location.clone(),
        };
        PodcastFiles { podcast, episodes }
    }

    /// Remove a podcast's directory and its episode files. A directory that is
    /// already gone counts as removed.
    pub fn remove_podcast_files(
        environment: &common_infrastructure::config::EnvironmentService,
        files: &PodcastFiles,
    ) -> Result<(), CustomError> {
        FileHandleWrapper::from_environment(environment).remove_dir(&files.podcast, &files.episodes)
    }
}

pub fn prepare_podcast_title_to_directory(
    settings: &SettingsService,
    channel: &Channel,
) -> Result<String, CustomError> {
    let retrieved_settings = required_settings(settings)?;
    // The podcast row does not exist yet at this point (this runs during
    // initial insert), so there can be no per-podcast settings override.
    let podcast = RSSFeedParser::parse_rss_feed(channel.clone());

    podfetch_media::naming::podcast_directory_name(
        &naming_rules(&retrieved_settings, None),
        &podcast,
    )
}

/// The naming scheme in effect: the podcast's own settings when they are
/// activated, the instance-wide ones otherwise.
pub fn naming_rules(
    settings: &crate::settings::Setting,
    podcast_settings: Option<&PodcastSetting>,
) -> NamingRules {
    let (replacement, podcast_format, episode_format) = match podcast_settings {
        Some(own) if own.activated => (
            &own.replacement_strategy,
            &own.podcast_format,
            &own.episode_format,
        ),
        _ => (
            &settings.replacement_strategy,
            &settings.podcast_format,
            &settings.episode_format,
        ),
    };
    NamingRules {
        replacement: Replacement::from_setting(replacement),
        podcast_format: podcast_format.clone(),
        episode_format: episode_format.clone(),
    }
}

/// The global settings row is created at startup, so a missing one is a bug.
fn required_settings(settings: &SettingsService) -> Result<crate::settings::Setting, CustomError> {
    settings.get_settings()?.ok_or_else(|| {
        tracing::error!("Global settings are missing");
        CustomErrorInner::Unknown(ErrorSeverity::Error).into()
    })
}

#[cfg(test)]
mod tests {
    // ── check_if_podcast_main_image_downloaded integration tests ─────────

    use super::FileService;
    use crate::test_support::tests::test_database as database;
    use podfetch_catalog::domain::podcast::NewPodcast;
    use podfetch_catalog::domain::podcast::PodcastRepository;
    use podfetch_catalog::persistence::podcast::DieselPodcastRepository;
    use std::io::Write;

    fn seed_podcast(image_url: &str, directory_id: &str) -> String {
        crate::test_support::tests::ensure_test_env_vars();
        let repo = DieselPodcastRepository::new(database());
        let id = uuid::Uuid::new_v4().to_string();
        let podcast = NewPodcast {
            name: "test-podcast".into(),
            directory_id: directory_id.to_string(),
            rssfeed: "https://example.com/feed.xml".into(),
            image_url: image_url.to_string(),
            directory_name: format!("podcasts/{directory_id}"),
            added_by: None,
        };
        repo.create(podcast).expect("seed podcast");
        id
    }

    fn cleanup_podcast(directory_id: &str) {
        use crate::test_support::tests::test_connection as get_connection;
        use diesel::RunQueryDsl;
        let _ = diesel::sql_query(format!(
            "DELETE FROM podcasts WHERE directory_id = '{directory_id}'"
        ))
        .execute(&mut get_connection());
    }

    #[tokio::test]
    async fn main_image_not_downloaded_when_podcast_not_found() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        crate::test_support::tests::ensure_test_env_vars();
        assert!(
            !FileService::check_if_podcast_main_image_downloaded(
                &crate::test_support::tests::app_state().podcasts,
                "nonexistent-id",
            ),
            "non-existent podcast → image not downloaded"
        );
    }

    #[tokio::test]
    async fn main_image_not_downloaded_when_url_is_http() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let dir_id = format!("test-http-{}", uuid::Uuid::new_v4().simple());
        seed_podcast("https://example.com/cover.jpg", &dir_id);

        crate::test_support::tests::ensure_test_env_vars();
        let result = FileService::check_if_podcast_main_image_downloaded(
            &crate::test_support::tests::app_state().podcasts,
            &dir_id,
        );
        cleanup_podcast(&dir_id);
        assert!(!result, "HTTP image_url → not downloaded");
    }

    #[tokio::test]
    async fn main_image_not_downloaded_when_local_file_missing() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let dir_id = format!("test-local-missing-{}", uuid::Uuid::new_v4().simple());
        seed_podcast("/tmp/does-not-exist-928347.jpg", &dir_id);

        crate::test_support::tests::ensure_test_env_vars();
        let result = FileService::check_if_podcast_main_image_downloaded(
            &crate::test_support::tests::app_state().podcasts,
            &dir_id,
        );
        cleanup_podcast(&dir_id);
        assert!(!result, "local path but file missing → not downloaded");
    }

    #[tokio::test]
    async fn main_image_downloaded_when_local_file_exists() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let dir_id = format!("test-local-exists-{}", uuid::Uuid::new_v4().simple());
        let tmp = std::env::temp_dir().join(format!(
            "podfetch-test-cover-{}.jpg",
            uuid::Uuid::new_v4().simple()
        ));
        {
            let mut f = std::fs::File::create(&tmp).expect("create temp file");
            f.write_all(b"fake-image-data").expect("write");
        }
        seed_podcast(&tmp.to_string_lossy(), &dir_id);

        crate::test_support::tests::ensure_test_env_vars();
        let result = FileService::check_if_podcast_main_image_downloaded(
            &crate::test_support::tests::app_state().podcasts,
            &dir_id,
        );
        cleanup_podcast(&dir_id);
        let _ = std::fs::remove_file(&tmp);
        assert!(result, "local file exists → downloaded");
    }
}
