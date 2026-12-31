//! The feed pipeline: adding podcasts (the catalog's subscriptions) and
//! refreshing them from their feeds, with what the other contexts need
//! from that: the media library stores the podcast's directory and cover,
//! the transcripts get the feed's transcript tags.
//!
//! Built once in the composition root ([`crate::app_state::AppState`]).

use crate::duration_filter::{SettingsLimits, YtDlpDurations};
use crate::episodes::{Episodes, PodcastEpisodeEntity};
use crate::media::{PodcastSettingsRepo, SettingsAdapter};
use crate::services::file::service::FileService;
use crate::services::podcast::service::PodcastService;
use crate::services::settings::service::SettingsService;
use crate::services::transcript::service::{FeedTranscriptTag, TranscriptService};
use common_infrastructure::config::EnvironmentService;
use common_infrastructure::db::Database;
use common_infrastructure::error::CustomError;
use podfetch_catalog::domain::podcast::Podcast;
use podfetch_catalog::feed::duration_filter::DurationFilter;
use podfetch_catalog::feed::{FeedSync, HttpFeedFetcher};
use podfetch_catalog::persistence::feed_checks::FeedChecks;
use podfetch_catalog::persistence::podcast::PodcastEntity;
use podfetch_catalog::subscribe::{Directories, PodcastStorage, SubscribeRequest, Subscriptions};
use podfetch_events::EventBus;
use podfetch_identity::api::Principal;
use podfetch_media::settings::MediaSettingsSource;
use rss::Channel;
use std::sync::Arc;
use uuid::Uuid;

/// Podcast covers: the file name in effect and the download.
pub struct CoverStore {
    environment: Arc<EnvironmentService>,
    podcasts: Arc<PodcastService>,
    settings: SettingsAdapter,
}

impl CoverStore {
    /// The cover file name in effect for the podcast; "image" if the
    /// settings can't be read.
    pub fn cover_filename(&self, podcast_id: Uuid) -> String {
        self.settings
            .for_podcast(&podcast_id.to_string())
            .map_or_else(
                |err| {
                    tracing::warn!("Could not resolve the cover file name: {err}");
                    "image".to_string()
                },
                |settings| settings.cover_filename,
            )
    }

    /// Downloads the podcast's cover into its directory and records it.
    pub async fn download(
        &self,
        directory_name: &str,
        image_url: String,
        directory_id: &str,
        cover_filename: &str,
    ) -> Result<(), CustomError> {
        FileService::download_podcast_image(
            &self.environment,
            &self.settings.settings.user_agent(),
            &self.podcasts,
            directory_name,
            image_url,
            directory_id,
            cover_filename,
        )
        .await
    }
}

/// The media library's side of a new podcast: its directory and cover.
struct MediaPodcastStorage(Arc<CoverStore>);

impl PodcastStorage for MediaPodcastStorage {
    fn create_directory(
        &self,
        channel: &Channel,
        directory_id_known: bool,
    ) -> Result<String, CustomError> {
        FileService::create_podcast_directory(
            &self.0.environment,
            &self.0.settings.settings,
            channel,
            directory_id_known,
        )
    }

    fn store_cover(&self, podcast: &Podcast) -> Result<(), CustomError> {
        // Subscribing runs on a blocking thread of the runtime.
        tokio::runtime::Handle::current().block_on(self.0.download(
            &podcast.directory_name,
            podcast.image_url.clone(),
            &podcast.directory_id,
            &self.0.cover_filename(podcast.id),
        ))
    }
}

/// Adding podcasts and refreshing them from their feeds.
pub struct FeedPipeline {
    subscriptions: Subscriptions,
    directories: Directories,
    feed_sync: FeedSync,
    transcripts: Arc<TranscriptService>,
    episodes: Arc<Episodes>,
    covers: Arc<CoverStore>,
    checks: FeedChecks,
}

impl FeedPipeline {
    #[allow(
        clippy::too_many_arguments,
        reason = "composition root wiring: one argument per collaborator"
    )]
    pub fn new(
        database: Database,
        environment: Arc<EnvironmentService>,
        podcasts: Arc<PodcastService>,
        episodes: Arc<Episodes>,
        transcripts: Arc<TranscriptService>,
        settings: Arc<SettingsService>,
        podcast_settings: PodcastSettingsRepo,
    ) -> Self {
        let fetcher = Arc::new(HttpFeedFetcher::new(environment.clone(), settings.clone()));
        let duration_filter = DurationFilter {
            limits: Arc::new(SettingsLimits(podcast_settings.clone())),
            durations: Arc::new(YtDlpDurations(environment.clone())),
        };
        let covers = Arc::new(CoverStore {
            environment: environment.clone(),
            podcasts,
            settings: SettingsAdapter {
                settings,
                podcast_settings,
            },
        });
        Self {
            subscriptions: Subscriptions::new(
                database.clone(),
                fetcher.clone(),
                Arc::new(MediaPodcastStorage(covers.clone())),
                environment.user_podcast_limit,
            ),
            checks: FeedChecks::new(database.clone()),
            feed_sync: FeedSync::new(database, fetcher).with_duration_filter(duration_filter),
            directories: Directories::new(environment),
            transcripts,
            episodes,
            covers,
        }
    }

    /// Whether `user` may add `adding` more podcasts. Every endpoint that
    /// subscribes the server to a feed - native API and compatibility layers
    /// alike - must call this.
    pub fn ensure_can_add(&self, user: &Principal, adding: u32) -> Result<(), CustomError> {
        self.subscriptions
            .ensure_can_add(user.id.into(), user.is_privileged_user(), adding)
    }

    /// When each podcast's feed was last checked.
    pub fn checks(&self) -> &FeedChecks {
        &self.checks
    }

    /// The podcast directories (iTunes, Podindex).
    pub fn directories(&self) -> &Directories {
        &self.directories
    }

    /// Adds the podcast (blocking: fetches the feed and the cover).
    pub fn add(&self, request: SubscribeRequest) -> Result<Podcast, CustomError> {
        self.subscriptions.subscribe(request)
    }

    /// Refreshes the podcast from its feed (the catalog's `FeedSync`) and
    /// hands on what the other contexts need from it: the feed transcript
    /// tags to the transcripts, a newly found cover to the media library.
    /// Returns the new episodes.
    pub fn refresh_episodes(
        &self,
        podcast: &PodcastEntity,
    ) -> Result<Vec<PodcastEpisodeEntity>, CustomError> {
        // Counted as checked even when the feed fails: the next scheduled
        // check comes an interval later, not every minute.
        if let Err(e) = self
            .checks
            .record(&podcast.id, chrono::Utc::now().naive_utc())
        {
            tracing::error!("Could not record the feed check of {}: {e}", podcast.name);
        }
        let report = self.feed_sync.sync(&podcast.clone().into())?;
        if let Some(cover) = report.new_cover {
            self.schedule_cover_download(podcast, cover);
        }
        for (episode_id, tags) in &report.transcripts {
            let tags: Vec<FeedTranscriptTag> = tags
                .iter()
                .map(|tag| FeedTranscriptTag {
                    url: tag.url.clone(),
                    mime_type: tag.mime_type.clone(),
                    language: tag.language.clone(),
                })
                .collect();
            // Feed refresh must never fail because of transcripts.
            if let Err(err) = self.transcripts.upsert_from_feed(*episode_id, &tags) {
                tracing::error!(
                    "Failed to upsert feed transcript tags for episode {episode_id}: {err:?}"
                );
            }
        }
        self.episodes.with_files(report.inserted)
    }

    /// Refreshes the podcast and announces it (`podcast.refreshed`).
    pub fn refresh(&self, podcast: &PodcastEntity, bus: &EventBus) -> Result<(), CustomError> {
        tracing::info!("Refreshing podcast: {}", podcast.name);
        self.refresh_episodes(podcast)?;
        PodcastService::announce_refreshed(podcast, bus);
        Ok(())
    }

    fn schedule_cover_download(&self, podcast: &PodcastEntity, image_url: String) {
        let Ok(runtime) = tokio::runtime::Handle::try_current() else {
            return;
        };
        let directory_name = podcast.directory_name.clone();
        let directory_id = podcast.directory_id.clone();
        let cover_filename = Uuid::parse_str(&podcast.id).map_or_else(
            |_| crate::settings::default_cover_filename(),
            |id| self.covers.cover_filename(id),
        );
        let name = podcast.name.clone();
        let covers = self.covers.clone();
        runtime.spawn(async move {
            tracing::info!("Downloading newly found cover of podcast {name}");
            if let Err(err) = covers
                .download(&directory_name, image_url, &directory_id, &cover_filename)
                .await
            {
                tracing::warn!("Could not download cover of podcast {name}: {err}");
            }
        });
    }
}
