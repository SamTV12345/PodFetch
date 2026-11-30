use crate::db::Database;
use common_infrastructure::error::CustomError;
use uuid::Uuid;

// ── PodcastSettings ─────────────────────────────────────────────────────────

use crate::podcast_settings::DieselPodcastSettingsRepository;
use podfetch_domain::podcast_settings::{PodcastSetting, PodcastSettingsRepository};

pub struct PodcastSettingsRepositoryImpl {
    inner: DieselPodcastSettingsRepository,
}

impl PodcastSettingsRepositoryImpl {
    pub fn new(database: Database) -> Self {
        Self {
            inner: DieselPodcastSettingsRepository::new(database),
        }
    }
}

impl PodcastSettingsRepository for PodcastSettingsRepositoryImpl {
    type Error = CustomError;

    fn get_settings(&self, podcast_id: Uuid) -> Result<Option<PodcastSetting>, Self::Error> {
        self.inner.get_settings(podcast_id).map_err(Into::into)
    }

    fn upsert_settings(&self, setting: PodcastSetting) -> Result<PodcastSetting, Self::Error> {
        self.inner.upsert_settings(setting).map_err(Into::into)
    }

    fn delete_settings(&self, podcast_id: Uuid) -> Result<(), Self::Error> {
        self.inner.delete_settings(podcast_id).map_err(Into::into)
    }
}

// ── Settings ────────────────────────────────────────────────────────────────

use crate::settings::DieselSettingsRepository;
use podfetch_domain::settings::{Setting, SettingRepository};

pub struct SettingsRepositoryImpl {
    inner: DieselSettingsRepository,
}

impl SettingsRepositoryImpl {
    pub fn new(database: Database) -> Self {
        Self {
            inner: DieselSettingsRepository::new(database),
        }
    }
}

impl SettingRepository for SettingsRepositoryImpl {
    type Error = CustomError;

    fn get_settings(&self) -> Result<Option<Setting>, Self::Error> {
        self.inner.get_settings().map_err(Into::into)
    }

    fn update_settings(&self, setting: Setting) -> Result<Setting, Self::Error> {
        self.inner.update_settings(setting).map_err(Into::into)
    }

    fn insert_default_settings(&self) -> Result<(), Self::Error> {
        self.inner.insert_default_settings().map_err(Into::into)
    }
}
