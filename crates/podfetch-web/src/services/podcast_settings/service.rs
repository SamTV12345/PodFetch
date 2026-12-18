use crate::podcast_settings::PodcastSetting;
use common_infrastructure::error::ErrorSeverity::Warning;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use podfetch_domain::podcast_settings::PodcastSettingsRepository;
use std::sync::Arc;
use uuid::Uuid;

#[derive(Clone)]
pub struct PodcastSettingsService {
    repository: Arc<dyn PodcastSettingsRepository<Error = CustomError>>,
    episodes: Arc<crate::episodes::Episodes>,
    podcasts: Arc<crate::services::podcast::service::PodcastService>,
}

impl PodcastSettingsService {
    pub fn new(
        repository: Arc<dyn PodcastSettingsRepository<Error = CustomError>>,
        episodes: Arc<crate::episodes::Episodes>,
        podcasts: Arc<crate::services::podcast::service::PodcastService>,
    ) -> Self {
        Self {
            repository,
            episodes,
            podcasts,
        }
    }

    pub fn get_settings(&self, podcast_id: Uuid) -> Result<Option<PodcastSetting>, CustomError> {
        self.repository
            .get_settings(podcast_id)
            .map(|setting| setting.map(Into::into))
    }

    /// Stores the podcast's settings and writes the new metadata into the
    /// tags of its downloaded files.
    pub fn update_settings(
        &self,
        setting_to_insert: PodcastSetting,
        media: &crate::media::MediaServices,
    ) -> Result<PodcastSetting, CustomError> {
        crate::duration_filter::validate(
            setting_to_insert.min_duration_seconds,
            setting_to_insert.max_duration_seconds,
        )?;
        let updated_setting = self
            .repository
            .upsert_settings(setting_to_insert.clone().into())?;
        let podcast_uuid = updated_setting.podcast_id;
        // Episodes hidden for their length come back when the new limits allow
        // them. A failure here must not undo the saved settings.
        if let Err(error) = self.episodes.apply_duration_limits(
            podcast_uuid,
            crate::duration_filter::limits_of(
                updated_setting.min_duration_seconds,
                updated_setting.max_duration_seconds,
            ),
        ) {
            tracing::warn!(
                "Could not apply the duration limits to the hidden episodes of {podcast_uuid}: {error}"
            );
        }
        let available_episodes = self.episodes.get_episodes_by_podcast_id(podcast_uuid)?;
        let podcast = self.podcasts.get_podcast(podcast_uuid).map_err(|_| {
            CustomError::from(CustomErrorInner::Conflict(
                "Podcast not found".to_string(),
                Warning,
            ))
        })?;

        let podcast = crate::media::media_podcast(&podcast);
        for episode in available_episodes {
            if episode.download_time.is_none() {
                continue;
            }
            let episode = crate::media::media_episode(&episode);
            if let Err(error) = media.downloader.retag(&episode, &podcast) {
                tracing::error!(
                    "Error while updating metadata for episode {}: {}",
                    episode.id,
                    error.inner
                );
            }
            if let Some(audio_path) = episode
                .file
                .file_episode_path
                .as_deref()
                .filter(|p| !p.is_empty())
            {
                media
                    .nfo
                    .regenerate_for_episode(&podcast, &episode, audio_path);
            }
        }

        media.nfo.ensure_cover_filename(&podcast);
        Ok(updated_setting.into())
    }
}
