//! Wiring of the media library: the adapters for its ports (catalog,
//! settings, transcripts, ffprobe), the translation of catalog entities
//! into its view, and accessors for code that has no injected
//! dependencies yet.
//!
//! Transitional: the episode use case is still a set of associated
//! functions and reaches the media library through [`services`]. The
//! catalog moves into its own crate in migration step 5.3; the adapters
//! here then call its API.

use crate::episodes::PodcastEpisodeEntity;
use crate::podcast_settings::PodcastSetting;
use crate::services::file::service::{FileService, naming_rules};
use crate::services::podcast_episode_chapter::service::PodcastEpisodeChapterService;
use crate::services::settings::service::SettingsService;
use common_infrastructure::config::EnvironmentService;
use common_infrastructure::db::Database;
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use common_infrastructure::http::user_agent_or_browser;
use common_infrastructure::ytdlp::DownloadQuality;
use podfetch_catalog::api::{CatalogApi, LocalCatalog};
use podfetch_catalog::domain::podcast_episode::PodcastEpisode as PodcastEpisodeDomain;
use podfetch_catalog::persistence::podcast::PodcastEntity;
use podfetch_domain::podcast_settings::PodcastSettingsRepository;
use podfetch_media::audio::Chapter;
use podfetch_media::auto_download::{AutoDownload, DownloadRunner};
use podfetch_media::catalog::{Catalog, MediaEpisode, MediaPodcast};
use podfetch_media::download::{Downloader, DurationProbe};
use podfetch_media::files::{EpisodeFile, EpisodeFileService};
use podfetch_media::library::{FileStateListener, MediaEvents, MediaLibrary};
use podfetch_media::nfo::{NfoFormat, NfoWriter};
use podfetch_media::persistence::{DieselEpisodeFileRepository, DieselSponsorblockRepository};
use podfetch_media::rescan::EpisodeRescanner;
use podfetch_media::settings::{MediaSettings, MediaSettingsSource};
use podfetch_media::sponsorblock::{SponsorblockClient, SponsorblockService, SponsorblockSwitch};
use podfetch_persistence::adapters::PodcastSettingsRepositoryImpl;
use std::str::FromStr;
use std::sync::Arc;
use uuid::Uuid;

/// The media library's services, wired to this application.
#[derive(Clone)]
pub struct MediaServices {
    pub files: Arc<EpisodeFileService>,
    pub sponsorblock: Arc<SponsorblockService>,
    pub nfo: Arc<NfoWriter>,
    pub downloader: Arc<Downloader>,
    pub rescanner: Arc<EpisodeRescanner>,
    pub auto_download: Arc<AutoDownload>,
    pub library: Arc<MediaLibrary>,
    pub episodes: Arc<crate::episodes::Episodes>,
    pub podcast_settings: PodcastSettingsRepo,
}

/// The podcasts' own settings, as the media wiring reads them.
pub type PodcastSettingsRepo = Arc<dyn PodcastSettingsRepository<Error = CustomError>>;

fn own_settings(
    repo: &PodcastSettingsRepo,
    podcast_id: Uuid,
) -> Result<Option<PodcastSetting>, CustomError> {
    repo.get_settings(podcast_id)
        .map(|setting| setting.map(Into::into))
}

impl MediaServices {
    pub fn build(
        database: Database,
        environment: Arc<EnvironmentService>,
        settings: Arc<SettingsService>,
        events: Arc<dyn MediaEvents>,
        broadcaster: crate::server::ChatServerHandle,
        http: reqwest::Client,
        podcasts: Arc<crate::services::podcast::service::PodcastService>,
    ) -> Self {
        let podcast_settings: PodcastSettingsRepo =
            Arc::new(PodcastSettingsRepositoryImpl::new(database.clone()));
        let files = Arc::new(EpisodeFileService::new(Arc::new(
            DieselEpisodeFileRepository::new(database.clone()),
        )));
        let episodes = Arc::new(crate::episodes::Episodes::new(
            database.clone(),
            files.clone(),
        ));
        let catalog_api: Arc<dyn CatalogApi> = Arc::new(LocalCatalog::new(database.clone()));
        let catalog: Arc<dyn Catalog> = Arc::new(CatalogAdapter {
            api: catalog_api.clone(),
            podcasts: podcasts.clone(),
            file_handler: environment.default_file_handler.to_string(),
            episodes: episodes.clone(),
            chapters: Arc::new(PodcastEpisodeChapterService::new(Arc::new(
                podfetch_catalog::persistence::chapter::PodcastEpisodeChapterRepositoryImpl::new(
                    database.clone(),
                ),
            ))),
        });
        let media_settings: Arc<dyn MediaSettingsSource> = Arc::new(SettingsAdapter {
            settings: settings.clone(),
            podcast_settings: podcast_settings.clone(),
        });
        let settings_for_queue = SettingsAdapter {
            settings: settings.clone(),
            podcast_settings: podcast_settings.clone(),
        };
        let sponsorblock = Arc::new(SponsorblockService::new(
            Arc::new(DieselSponsorblockRepository::new(database)),
            SponsorblockClient::new(http, environment.sponsorblock_api_url.as_deref()),
            Arc::new(SettingsSponsorblockSwitch(settings)),
        ));
        let nfo = Arc::new(NfoWriter::new(
            catalog.clone(),
            media_settings.clone(),
            podfetch_storage::FileHandleWrapper::from_environment(&environment),
        ));
        let downloader = Arc::new(Downloader::new(
            environment,
            catalog.clone(),
            media_settings,
            files.clone(),
            sponsorblock.clone(),
            nfo.clone(),
            Arc::new(Ffprobe),
        ));
        let rescanner = Arc::new(EpisodeRescanner::new(downloader.clone()));
        let library = Arc::new(MediaLibrary::new(
            catalog.clone(),
            downloader.clone(),
            files.clone(),
            events,
            Arc::new(UiFileListener {
                ui: broadcaster,
                episodes: episodes.clone(),
                podcasts,
            }),
        ));
        let auto_download = Arc::new(AutoDownload::new(
            catalog.clone(),
            Arc::new(settings_for_queue),
            Arc::new(DownloadIfMissing {
                catalog: catalog_api,
                files: files.clone(),
                library: library.clone(),
                episodes: episodes.clone(),
            }),
        ));
        Self {
            files,
            sponsorblock,
            nfo,
            downloader,
            rescanner,
            auto_download,
            library,
            episodes,
            podcast_settings,
        }
    }

    /// The transcripts' view of the downloaded episodes.
    pub fn transcript_sources(&self) -> TranscriptSources {
        TranscriptSources {
            files: self.files.clone(),
            podcast_settings: self.podcast_settings.clone(),
        }
    }
}

/// Auto-downloads the podcast's latest episodes now and waits until they
/// are done. For one-shot processes (the command line) that run no event
/// processor; the server reacts to `podcast.refreshed` instead.
///
/// Its events go to the outbox; the server delivers them when it runs.
pub fn auto_download_now(
    auto_download: &AutoDownload,
    podcast_id: &str,
) -> Result<(), CustomError> {
    auto_download.podcast_refreshed(podcast_id)?;
    while !auto_download
        .queue()
        .wait_idle(std::time::Duration::from_secs(60))
    {}
    Ok(())
}

// ── Translation ─────────────────────────────────────────────────────────

pub fn media_episode(episode: &PodcastEpisodeEntity) -> MediaEpisode {
    MediaEpisode {
        id: episode.id.clone(),
        episode_id: episode.episode_id.clone(),
        podcast_id: episode.podcast_id.clone(),
        name: episode.name.clone(),
        url: episode.url.clone(),
        image_url: episode.image_url.clone(),
        date_of_recording: episode.date_of_recording.clone(),
        description: episode.description.clone(),
        guid: episode.guid.clone(),
        total_time: episode.total_time,
        episode_numbering_processed: episode.episode_numbering_processed,
        youtube_video_id: episode.youtube_video_id.clone(),
        file: EpisodeFile {
            episode_id: episode.id.clone(),
            download_time: episode.download_time,
            file_episode_path: episode.file_episode_path.clone(),
            file_image_path: episode.file_image_path.clone(),
            download_location: episode.download_location.clone(),
            deleted: episode.deleted,
        },
    }
}

pub fn media_podcast(podcast: &PodcastEntity) -> MediaPodcast {
    MediaPodcast {
        id: podcast.id.clone(),
        directory_id: podcast.directory_id.clone(),
        name: podcast.name.clone(),
        directory_name: podcast.directory_name.clone(),
        image_url: podcast.image_url.clone(),
        original_image_url: podcast.original_image_url.clone(),
        author: podcast.author.clone(),
        keywords: podcast.keywords.clone(),
        language: podcast.language.clone(),
        summary: podcast.summary.clone(),
        guid: podcast.guid.clone(),
        download_location: podcast.download_location.clone(),
    }
}

fn parse_id(id: &str) -> Result<Uuid, CustomError> {
    Uuid::parse_str(id).map_err(|_| CustomErrorInner::NotFound(ErrorSeverity::Warning).into())
}

// ── Ports ───────────────────────────────────────────────────────────────

/// The catalog as the media library reaches it.
/// Reads go through the catalog's API; the commands still through the
/// episode use case until it moves into the catalog crate (step 5.3c).
pub struct CatalogAdapter {
    api: Arc<dyn CatalogApi>,
    podcasts: Arc<crate::services::podcast::service::PodcastService>,
    file_handler: String,
    episodes: Arc<crate::episodes::Episodes>,
    chapters: Arc<PodcastEpisodeChapterService>,
}

fn not_found() -> CustomError {
    CustomErrorInner::NotFound(ErrorSeverity::Warning).into()
}

impl CatalogAdapter {
    fn media_episodes(
        &self,
        episodes: Vec<PodcastEpisodeDomain>,
    ) -> Result<Vec<MediaEpisode>, CustomError> {
        Ok(self
            .episodes
            .with_files(episodes)?
            .iter()
            .map(media_episode)
            .collect())
    }
}

impl Catalog for CatalogAdapter {
    fn podcast(&self, podcast_id: &str) -> Result<MediaPodcast, CustomError> {
        let podcast = self
            .api
            .podcast(parse_id(podcast_id)?)?
            .ok_or_else(not_found)?;
        Ok(media_podcast(&PodcastEntity::from(podcast)))
    }

    fn episodes_of_podcast(&self, podcast_id: &str) -> Result<Vec<MediaEpisode>, CustomError> {
        self.media_episodes(self.api.episodes_of_podcast(parse_id(podcast_id)?)?)
    }

    fn latest_episodes(&self, podcast_id: &str, n: i32) -> Result<Vec<MediaEpisode>, CustomError> {
        self.media_episodes(
            self.api
                .latest_episodes(parse_id(podcast_id)?, i64::from(n))?,
        )
    }

    fn position_of_episode(
        &self,
        podcast_id: &str,
        date_of_recording: &str,
    ) -> Result<usize, CustomError> {
        self.episodes
            .get_position_of_episode(date_of_recording, parse_id(podcast_id)?)
    }

    fn episode_count(&self, podcast_id: &str) -> Result<usize, CustomError> {
        self.episodes.get_total_episode_count(parse_id(podcast_id)?)
    }

    fn track_number(&self, podcast_id: &str, date_of_recording: &str) -> Result<i64, CustomError> {
        self.episodes
            .get_track_number_for_episode(parse_id(podcast_id)?, date_of_recording)
    }

    fn podcast_cover_downloaded(&self, directory_id: &str) -> bool {
        FileService::check_if_podcast_main_image_downloaded(&self.podcasts, directory_id)
    }

    fn set_numbered(&self, episode: &MediaEpisode, numbered: bool) -> Result<(), CustomError> {
        self.episodes
            .update_episode_numbering_processed(numbered, &episode.episode_id)
    }

    fn set_duration(&self, episode: &MediaEpisode, seconds: i32) -> Result<(), CustomError> {
        self.episodes
            .update_total_time(&episode.episode_id, seconds)
    }

    fn save_chapter(&self, episode: &MediaEpisode, chapter: &Chapter) -> Result<(), CustomError> {
        self.chapters.save_chapter(chapter, &episode.id)
    }

    fn set_podcast_image(
        &self,
        podcast: &MediaPodcast,
        image_url: &str,
    ) -> Result<(), CustomError> {
        self.podcasts
            .update_podcast_image(&podcast.directory_id, image_url, &self.file_handler)
    }
}

/// The settings the media library works by, for one podcast.
pub struct SettingsAdapter {
    pub settings: Arc<SettingsService>,
    pub podcast_settings: PodcastSettingsRepo,
}

impl MediaSettingsSource for SettingsAdapter {
    fn for_podcast(&self, podcast_id: &str) -> Result<MediaSettings, CustomError> {
        let global = self.settings.get_settings()?.ok_or_else(|| {
            tracing::error!("Global settings are missing");
            CustomError::from(CustomErrorInner::Unknown(ErrorSeverity::Error))
        })?;
        let own = own_settings(&self.podcast_settings, parse_id(podcast_id)?)?;
        Ok(resolve_media_settings(&global, own.as_ref()))
    }

    fn max_parallel_downloads(&self) -> Result<usize, CustomError> {
        Ok(self.settings.get_settings()?.map_or(1, |settings| {
            settings.max_parallel_downloads.max(1) as usize
        }))
    }
}

/// How the instance-wide and the podcast's own settings combine. Naming,
/// cover, NFO and "one cover" follow the podcast's settings only when they
/// are activated; numbering is on when either layer turns it on; the
/// existing-file-name, direct-path, transcoding and loudness options are
/// instance-wide; auto-transcription is per podcast; what of a YouTube
/// video is downloaded follows the activated podcast settings, and is the
/// audio otherwise; the first episode number is the podcast's own one when
/// it has one; auto-download is on
/// when either layer turns it on, and how many episodes it keeps follows
/// the activated podcast settings.
pub fn resolve_media_settings(
    global: &crate::settings::Setting,
    own: Option<&PodcastSetting>,
) -> MediaSettings {
    let activated = own.filter(|s| s.activated);
    let cover_filename = activated.map_or(&global.cover_filename, |s| &s.cover_filename);
    let cover_filename = match cover_filename.trim() {
        "" => "image".to_string(),
        name => name.to_string(),
    };
    let nfo_format = activated.map_or(&global.nfo_format, |s| &s.nfo_format);
    MediaSettings {
        naming: naming_rules(global, own),
        use_existing_filename: global.use_existing_filename,
        direct_paths: global.direct_paths,
        auto_transcode_opus: global.auto_transcode_opus,
        normalize_loudness: global.normalize_loudness,
        use_one_cover: podfetch_media::rules::use_one_cover_from(
            own.map(|s| (s.activated, s.use_one_cover_for_all_episodes)),
            global.use_one_cover_for_all_episodes,
        ),
        numbering: podfetch_media::rules::numbering_from(
            own.map(|s| s.episode_numbering),
            Some(global.episode_numbering),
        ),
        first_episode_number: own
            .and_then(|s| s.first_episode_number)
            .unwrap_or(global.first_episode_number)
            .try_into()
            .unwrap_or(0),
        cover_filename,
        nfo_format: NfoFormat::from_str(nfo_format).unwrap_or_default(),
        auto_download: own.is_some_and(|s| s.auto_download) || global.auto_download,
        prefill: activated.map_or(global.podcast_prefill, |s| s.podcast_prefill),
        download_quality: activated.map_or(DownloadQuality::Audio, |s| {
            DownloadQuality::parse(&s.download_quality)
        }),
        user_agent: user_agent_or_browser(global.user_agent.as_deref()),
    }
}

/// SponsorBlock is on unless the admin turned it off in the settings.
pub struct SettingsSponsorblockSwitch(pub Arc<SettingsService>);

impl SponsorblockSwitch for SettingsSponsorblockSwitch {
    fn enabled(&self) -> Result<bool, CustomError> {
        Ok(self
            .0
            .get_settings()?
            .is_none_or(|settings| settings.sponsorblock_enabled))
    }
}

/// What the transcripts need to know about a downloaded episode: its audio
/// path (this library's record) and the podcast's auto-transcribe setting.
pub struct TranscriptSources {
    files: Arc<EpisodeFileService>,
    podcast_settings: PodcastSettingsRepo,
}

impl podfetch_transcripts::handlers::DownloadedEpisodes for TranscriptSources {
    fn audio_path(&self, episode_id: Uuid) -> Result<Option<String>, CustomError> {
        Ok(self.files.file(&episode_id.to_string())?.file_episode_path)
    }

    fn auto_transcribe(&self, podcast_id: Uuid) -> Result<bool, CustomError> {
        Ok(own_settings(&self.podcast_settings, podcast_id)?
            .is_some_and(|settings| settings.auto_transcribe))
    }
}

/// Measures durations with ffprobe.
pub struct Ffprobe;

impl DurationProbe for Ffprobe {
    fn duration(&self, file_path: &str) -> Result<f64, CustomError> {
        podfetch_audiobooks::services::audio_probe::probe_audio_file(std::path::Path::new(
            file_path,
        ))
        .map(|probed| probed.duration)
        .map_err(|err| CustomErrorInner::Conflict(err.to_string(), ErrorSeverity::Warning).into())
    }
}

/// Downloads an episode for the auto-download queue, unless its file is
/// there already or the user deleted it in the meantime.
pub struct DownloadIfMissing {
    catalog: Arc<dyn CatalogApi>,
    files: Arc<EpisodeFileService>,
    library: Arc<MediaLibrary>,
    episodes: Arc<crate::episodes::Episodes>,
}

impl DownloadRunner for DownloadIfMissing {
    fn download(&self, episode_id: &str) -> Result<(), CustomError> {
        let Some(episode) = self.catalog.episode(parse_id(episode_id)?)? else {
            return Ok(());
        };
        if self.files.file(&episode.id.to_string())?.deleted {
            return Ok(());
        }
        let podcast = self
            .catalog
            .podcast(episode.podcast_id)?
            .ok_or_else(not_found)?;
        self.library.download_if_missing(
            &media_episode(&self.episodes.with_file(episode)?),
            &media_podcast(&PodcastEntity::from(podcast)),
        )
    }
}

/// The media library's events, onto the event bus.
pub struct BusEvents(pub Arc<podfetch_events::EventBus>);

impl MediaEvents for BusEvents {
    fn downloaded(&self, event: podfetch_media::events::EpisodeDownloaded) {
        crate::podcast_events::publish(&self.0, &event);
    }

    fn download_failed(&self, event: podfetch_media::events::EpisodeDownloadFailed) {
        crate::podcast_events::publish(&self.0, &event);
    }
}

/// Tells the UI about files coming and going.
struct UiFileListener {
    ui: crate::server::ChatServerHandle,
    episodes: Arc<crate::episodes::Episodes>,
    podcasts: Arc<crate::services::podcast::service::PodcastService>,
}

impl FileStateListener for UiFileListener {
    fn available(&self, episode_id: &str, podcast_id: &str) {
        let episode = parse_id(episode_id)
            .and_then(|id| self.episodes.get_podcast_episode_by_internal_id(id));
        let podcast = parse_id(podcast_id).and_then(|id| self.podcasts.get_podcast(id));
        match (episode, podcast) {
            (Ok(Some(episode)), Ok(podcast)) => {
                self.ui
                    .broadcast_podcast_episode_offline_available(&episode, &podcast);
            }
            _ => tracing::warn!("Could not announce the download of episode {episode_id}"),
        }
    }

    fn removed(&self, episode_id: &str) {
        match parse_id(episode_id)
            .and_then(|id| self.episodes.get_podcast_episode_by_internal_id(id))
        {
            Ok(Some(episode)) => {
                self.ui.broadcast_podcast_episode_deleted_locally(&episode);
            }
            _ => tracing::warn!("Could not announce the removal of episode {episode_id}"),
        }
    }
}

/// Removes the files of episodes older than the podcast's cleanup
/// period (its own setting, `days_from_settings` otherwise). Episodes a
/// user marked as favorite keep their files.
pub fn cleanup_old_episodes(state: &crate::app_state::AppState, days_from_settings: i32) {
    let library = &state.media.library;
    let Ok(podcasts) = state.podcasts.get_all_podcasts_raw() else {
        return;
    };

    for p in podcasts {
        let Ok(p_uuid) = crate::episodes::parse_id(&p.id) else {
            continue;
        };
        let Ok(podcast_settings) = state.podcast_settings_service.get_settings(p_uuid) else {
            continue;
        };
        let days = match podcast_settings {
            Some(podcast_settings) if podcast_settings.auto_cleanup => {
                podcast_settings.auto_cleanup_days
            }
            _ => days_from_settings,
        };

        let old_podcast_episodes = match state
            .episodes
            .get_podcast_episodes_older_than_days(days, p_uuid)
        {
            Ok(episodes) => episodes,
            Err(err) => {
                tracing::error!(
                    "Error loading old podcast episodes for podcast {}: {}",
                    p.id,
                    err
                );
                continue;
            }
        };

        tracing::info!("Cleaning up {} old episodes", old_podcast_episodes.len());
        for old_podcast_episode in old_podcast_episodes {
            let episode_id = match crate::episodes::parse_id(&old_podcast_episode.id) {
                Ok(id) => id,
                Err(err) => {
                    tracing::error!("Invalid episode id {}: {}", old_podcast_episode.id, err);
                    continue;
                }
            };
            match state
                .favorite_podcast_episode_service
                .is_liked_by_someone(episode_id)
            {
                Ok(true) => {
                    continue;
                }
                Ok(false) => {}
                Err(e) => {
                    tracing::error!("Error checking if podcast episode is liked.{e}");
                }
            }

            if let Err(err) =
                library.remove_file(&crate::media::media_episode(&old_podcast_episode))
            {
                tracing::error!(
                    "Error removing the files of episode {}: {err}",
                    old_podcast_episode.id
                );
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn own(activated: bool, quality: &str) -> PodcastSetting {
        PodcastSetting {
            activated,
            download_quality: quality.to_string(),
            ..PodcastSetting::default()
        }
    }

    fn quality(own: Option<&PodcastSetting>) -> DownloadQuality {
        resolve_media_settings(&crate::settings::Setting::default(), own).download_quality
    }

    #[test]
    fn a_podcast_downloads_the_picture_only_when_its_own_settings_are_on_and_ask_for_it() {
        assert_eq!(
            quality(Some(&own(true, "video-1080"))),
            DownloadQuality::Video1080
        );
        assert_eq!(
            quality(Some(&own(false, "video-1080"))),
            DownloadQuality::Audio
        );
        assert_eq!(quality(None), DownloadQuality::Audio);
    }

    #[test]
    fn a_value_nobody_knows_is_audio_so_it_cannot_fill_the_disk() {
        assert_eq!(
            quality(Some(&own(true, "video-8k"))),
            DownloadQuality::Audio
        );
        assert_eq!(quality(Some(&own(true, ""))), DownloadQuality::Audio);
    }

    #[test]
    fn a_podcast_can_start_counting_at_its_own_number() {
        let first = |instance: i32, own: Option<i32>| {
            let global = crate::settings::Setting {
                first_episode_number: instance,
                ..Default::default()
            };
            let own = PodcastSetting {
                first_episode_number: own,
                ..PodcastSetting::default()
            };
            resolve_media_settings(&global, Some(&own)).first_episode_number
        };

        assert_eq!(first(0, None), 0);
        assert_eq!(first(1, None), 1);
        assert_eq!(first(1, Some(0)), 0);
        assert_eq!(first(0, Some(100)), 100);
        // A negative number from a client would end up as "-5" in file names.
        assert_eq!(first(-5, None), 0);
        assert_eq!(first(1, Some(-5)), 0);
    }
}
