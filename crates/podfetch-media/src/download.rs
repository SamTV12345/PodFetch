//! Downloading an episode: fetch the audio (and its image), name and store
//! the files, tag them, and record what the file tells about the episode.

use crate::audio::{Chapter, EpisodeTags, TagFormat};
use crate::catalog::{Catalog, MediaEpisode, MediaPodcast};
use crate::files::EpisodeFileService;
use crate::naming::EpisodeNaming;
use crate::nfo::NfoWriter;
use crate::settings::{MediaSettings, MediaSettingsSource};
use crate::sponsorblock::{EpisodeToCheck, SponsorblockService};
use common_infrastructure::config::{EnvironmentService, FileHandlerType};
use common_infrastructure::error::{CustomError, map_reqwest_error};
use common_infrastructure::http::get_sync_client;
use common_infrastructure::mutex::LockResultExt;
use common_infrastructure::runtime::{PODCAST_FILENAME, is_default_image_url};
use podfetch_storage::{
    FileHandleWrapper, FileRequest, FileType, FilenameBuilder, FilenameBuilderReturn,
    create_available_directory, determine_file_extension, resolve_file_handler_type,
};
use reqwest::header::{ACCEPT_ENCODING, HeaderMap, HeaderValue};
use std::collections::HashSet;
use std::io::Read;
use std::path::Path;
use std::sync::{Arc, Mutex};

/// Where an episode is downloaded to before it gets its name, removed when
/// dropped unless it was moved away. For local storage it sits in the
/// podcast's folder: the move into place is a rename on the same disk, never
/// a copy, and nothing lands in a `/tmp` that may live in RAM. For S3 it is
/// in the temp folder, and is removed after the upload.
pub(crate) struct Staging {
    path: std::path::PathBuf,
}

impl Staging {
    pub(crate) fn in_directory(directory: &Path) -> Result<Self, CustomError> {
        std::fs::create_dir_all(directory).map_err(|error| {
            common_infrastructure::error::map_io_error(
                error,
                Some(directory.to_string_lossy().into_owned()),
                common_infrastructure::error::ErrorSeverity::Error,
            )
        })?;
        remove_leftovers(directory, LEFTOVERS_AFTER);
        Ok(Self {
            path: directory.join(format!(".podfetch-download-{}.part", uuid::Uuid::new_v4())),
        })
    }

    /// A second staging file in the same directory, for a changed version of
    /// `other`.
    fn beside(other: &Self) -> Self {
        Self {
            path: other
                .path
                .with_file_name(format!(".podfetch-download-{}.part", uuid::Uuid::new_v4())),
        }
    }

    pub(crate) fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for Staging {
    fn drop(&mut self) {
        if self.path.exists()
            && let Err(error) = std::fs::remove_file(&self.path)
        {
            tracing::warn!("Could not remove {}: {error}", self.path.display());
        }
    }
}

/// A staging file or yt-dlp folder untouched this long belongs to a download
/// that never finished: PodFetch was killed, or the machine froze.
const LEFTOVERS_AFTER: std::time::Duration = std::time::Duration::from_secs(24 * 60 * 60);

/// Removes the staging files and yt-dlp folders that downloads killed
/// mid-way left in `directory`; `Drop` never ran for them.
fn remove_leftovers(directory: &Path, older_than: std::time::Duration) {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().into_owned();
        let ours = (name.starts_with(".podfetch-download-") && name.ends_with(".part"))
            || name.starts_with(".podfetch-yt-");
        let stale = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|modified| modified.elapsed().ok())
            .is_some_and(|age| age >= older_than);
        if !ours || !stale {
            continue;
        }
        let path = entry.path();
        let removed = if path.is_dir() {
            std::fs::remove_dir_all(&path)
        } else {
            std::fs::remove_file(&path)
        };
        match removed {
            Ok(()) => tracing::info!("Removed {} left by an unfinished download", path.display()),
            Err(error) => tracing::warn!("Could not remove {}: {error}", path.display()),
        }
    }
}

/// Brings the staged episode to the common loudness. An episode that becomes
/// Opus is encoded then anyway: for it, this returns the ffmpeg filter to use
/// instead of encoding it twice. A failure is logged and leaves the episode as
/// it was downloaded.
fn normalize(staging: &Staging, suffix: &str, becomes_opus: bool) -> Option<String> {
    use crate::audio::loudness;
    let result = loudness::normalizing_filter(staging.path()).and_then(|filter| {
        let Some(filter) = filter else {
            return Ok(None);
        };
        if becomes_opus {
            return Ok(Some(filter));
        }
        let normalized = Staging::beside(staging);
        if loudness::apply_filter(staging.path(), normalized.path(), suffix, &filter)? {
            std::fs::rename(normalized.path(), staging.path()).map_err(|error| {
                common_infrastructure::error::map_io_error(
                    error,
                    Some(staging.path().to_string_lossy().into_owned()),
                    common_infrastructure::error::ErrorSeverity::Warning,
                )
            })?;
        }
        Ok(None)
    });
    result.unwrap_or_else(|error| {
        tracing::warn!("Could not normalise the loudness, keeping the episode as it is: {error}");
        None
    })
}

/// Whether the downloaded file is an HLS playlist rather than audio; reads
/// only its start.
fn starts_with_hls_playlist(path: &Path) -> bool {
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut prefix = [0; 4096];
    let count = file.read(&mut prefix).unwrap_or(0);
    crate::audio::convert::is_hls_playlist(&prefix[..count])
}

/// Measures the real length of an audio file.
pub trait DurationProbe: Send + Sync {
    /// Length in seconds.
    fn duration(&self, file_path: &str) -> Result<f64, CustomError>;
}

pub struct Downloader {
    pub(crate) environment: Arc<EnvironmentService>,
    pub(crate) catalog: Arc<dyn Catalog>,
    pub(crate) settings: Arc<dyn MediaSettingsSource>,
    pub(crate) files: Arc<EpisodeFileService>,
    pub(crate) sponsorblock: Arc<SponsorblockService>,
    pub(crate) nfo: Arc<NfoWriter>,
    pub(crate) probe: Arc<dyn DurationProbe>,
    pub(crate) storage: FileHandleWrapper,
    /// Where running downloads will store their files: not recorded yet, but
    /// not free either. Name (see `stem_key`) and episode id.
    reserved: Mutex<Vec<(String, String)>>,
}

/// Keeps a file name for one episode until its path is recorded.
pub(crate) struct ReservedStem<'a> {
    pub(crate) stem: String,
    entry: (String, String),
    reserved: &'a Mutex<Vec<(String, String)>>,
}

impl Drop for ReservedStem<'_> {
    fn drop(&mut self) {
        let mut reserved = self.reserved.lock().ignore_poison();
        if let Some(position) = reserved.iter().position(|entry| *entry == self.entry) {
            reserved.swap_remove(position);
        }
    }
}

/// `path` without its extension, the same for every way of writing it. Two
/// episodes must not differ by the extension alone: they would share the
/// cover, the NFO file and the name after a conversion to Opus.
fn stem_key(path: &str) -> String {
    let path = path.replace('\\', "/").to_lowercase();
    match path.rsplit_once('.') {
        Some((stem, extension)) if !extension.contains('/') => stem.to_string(),
        _ => path,
    }
}

/// The stem of the file at `path` if it is `stem` or `stem-<n>` directly in
/// `directory`.
pub(crate) fn own_stem(path: &str, directory: &str, stem: &str) -> Option<String> {
    let key = stem_key(path);
    let wanted = stem_key(&format!("{directory}/{stem}.mp3"));
    let number = key.strip_prefix(&wanted)?;
    let fits = number.is_empty()
        || number
            .strip_prefix('-')
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    fits.then(|| format!("{stem}{number}"))
}

impl Downloader {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        environment: Arc<EnvironmentService>,
        catalog: Arc<dyn Catalog>,
        settings: Arc<dyn MediaSettingsSource>,
        files: Arc<EpisodeFileService>,
        sponsorblock: Arc<SponsorblockService>,
        nfo: Arc<NfoWriter>,
        probe: Arc<dyn DurationProbe>,
    ) -> Self {
        Self {
            storage: FileHandleWrapper::from_environment(&environment),
            environment,
            catalog,
            settings,
            files,
            sponsorblock,
            nfo,
            probe,
            reserved: Mutex::default(),
        }
    }

    /// The file name for an episode whose file lies directly in the podcast's
    /// directory: `stem`, or `stem-<n>` when another episode has that one.
    /// An episode that has one of these names already keeps it.
    pub(crate) fn reserve_stem(
        &self,
        directory: &str,
        stem: &str,
        episode_id: &str,
    ) -> Result<ReservedStem<'_>, CustomError> {
        let mut reserved = self.reserved.lock().ignore_poison();
        let (own, others): (Vec<_>, Vec<_>) = self
            .files
            .audio_below(directory)?
            .into_iter()
            .partition(|(id, _)| id == episode_id);
        let mut taken: HashSet<String> = others.iter().map(|(_, path)| stem_key(path)).collect();
        taken.extend(
            reserved
                .iter()
                .filter(|(_, id)| id != episode_id)
                .map(|(key, _)| key.clone()),
        );
        // Any extension will do, `stem_key` drops it.
        let key_of = |stem: &str| stem_key(&format!("{directory}/{stem}.mp3"));
        let current = own
            .iter()
            .find_map(|(_, path)| own_stem(path, directory, stem));
        let numbered = (1_u32..).map(|n| format!("{stem}-{n}"));
        let stem = current
            .into_iter()
            .chain([stem.to_string()])
            .chain(numbered)
            .find(|candidate| !taken.contains(&key_of(candidate)))
            .expect("there are more numbers than episodes");
        let entry = (key_of(&stem), episode_id.to_string());
        reserved.push(entry.clone());
        Ok(ReservedStem {
            stem,
            entry,
            reserved: &self.reserved,
        })
    }

    pub(crate) fn file_handler(&self) -> &FileHandlerType {
        &self.environment.default_file_handler
    }

    /// Downloads `episode` of `podcast` and records its files. Steps after
    /// storing the audio (tags, chapters, transcripts, SponsorBlock,
    /// duration, Opus, NFO) only log their failures.
    #[tracing::instrument(skip_all, fields(
        episode_id = episode.id,
        episode_name = %episode.name,
        podcast_id = podcast.id,
    ))]
    pub fn download(
        &self,
        episode: &MediaEpisode,
        podcast: &MediaPodcast,
    ) -> Result<(), CustomError> {
        let settings = self.settings.for_podcast(&podcast.id)?;
        let mut header_map = HeaderMap::new();
        header_map.insert(ACCEPT_ENCODING, HeaderValue::from_static("identity"));
        let client = get_sync_client(&self.environment)
            .user_agent(&settings.user_agent)
            .default_headers(header_map)
            .no_gzip()
            .no_brotli()
            .no_deflate()
            .timeout(None)
            .no_zstd()
            .build()
            .map_err(map_reqwest_error)?;
        let staging = Staging::in_directory(&match self.file_handler() {
            FileHandlerType::Local => std::path::PathBuf::from(&podcast.directory_name),
            FileHandlerType::S3 => std::env::temp_dir(),
        })?;
        let is_youtube = crate::youtube::is_youtube_episode(&episode.url);
        // Only a YouTube watch page offers a choice; a feed's enclosure is
        // downloaded as it is.
        let video_download = is_youtube && settings.download_quality.is_video();
        let mut suffix = if is_youtube {
            crate::youtube::download_to_path(
                &self.environment,
                &episode.url,
                staging.path(),
                settings.download_quality,
            )?
        } else {
            crate::images::stream_to_path(
                &self.environment,
                &settings.user_agent,
                &episode.url,
                FileType::Audio,
                staging.path(),
            )?
        };
        if starts_with_hls_playlist(staging.path()) {
            tracing::info!(
                "Episode {} is served as an HLS playlist, downloading via ffmpeg",
                episode.episode_id
            );
            suffix = crate::audio::convert::download_hls_episode_to_path(
                &episode.url,
                &settings.user_agent,
                staging.path(),
            )?;
        }
        // On S3 the transcode step below has no local file to work on.
        let becomes_opus = settings.auto_transcode_opus
            && !video_download
            && *self.file_handler() == FileHandlerType::Local;
        let loudness_filter = if settings.normalize_loudness && !video_download {
            normalize(&staging, &suffix, becomes_opus)
        } else {
            None
        };
        let episode_has_own_image =
            crate::rules::episode_has_own_image(&episode.image_url, &podcast.original_image_url);
        let podcast_main_image_downloaded =
            self.catalog.podcast_cover_downloaded(&podcast.directory_id);

        // Download when: episode has its own image, or the podcast main image
        // hasn't been downloaded yet (and we're not forced to use one cover).
        let should_download_main_image = crate::rules::should_download_image(
            settings.use_one_cover,
            episode_has_own_image,
            podcast_main_image_downloaded,
        );

        let mut image_data = if should_download_main_image {
            let image_url = if episode_has_own_image {
                Some(episode.image_url.as_str())
            } else if !is_default_image_url(&podcast.original_image_url) {
                tracing::info!(
                    "Episode {} has no image, falling back to podcast image",
                    episode.episode_id
                );
                Some(podcast.original_image_url.as_str())
            } else {
                None
            };

            match image_url {
                Some(url) => Some(crate::images::fetch_with_suffix(
                    &self.environment,
                    &settings.user_agent,
                    determine_file_extension(url, &client, FileType::Image),
                    url,
                )?),
                None => Some(crate::images::default_image()),
            }
        } else {
            None
        };

        let mut episode_stem = self.episode_stem(episode, &settings)?;
        // Kept until the end, when the path is recorded.
        let _reserved = if settings.direct_paths {
            let reserved =
                self.reserve_stem(&podcast.directory_name, &episode_stem, &episode.id)?;
            episode_stem.clone_from(&reserved.stem);
            Some(reserved)
        } else {
            None
        };
        let paths = FilenameBuilder::default()
            .with_podcast_directory(&podcast.directory_name)
            .with_episode_stem(&episode_stem)
            .with_suffix(&suffix)
            .with_image_suffix(
                &image_data
                    .as_ref()
                    .map_or_else(|| "jpg".to_string(), |data| data.0.clone()),
            )
            .with_image_filename(&settings.cover_filename)
            .with_filename(PODCAST_FILENAME)
            .with_direct_paths(settings.direct_paths)
            .build(|directory| episode_directory_available(&self.storage, &directory, podcast))?;

        if !self.storage.path_exists(
            &podcast.directory_name,
            FileRequest::Directory,
            self.file_handler(),
        ) {
            self.storage
                .create_dir(&podcast.directory_name, self.file_handler())?;
        }

        // `paths.filename` is a `String`, so its parent is valid UTF-8 too.
        if let Some(parent) = Path::new(&paths.filename).parent().and_then(Path::to_str)
            && !self
                .storage
                .path_exists(parent, FileRequest::Directory, self.file_handler())
        {
            self.storage.create_dir(parent, self.file_handler())?;
        }

        let image_written =
            should_download_main_image && image_data.as_ref().is_some_and(|d| !d.1.is_empty());
        if image_written && let Some(ref mut data) = image_data {
            self.storage.write_file(
                &paths.image_filename,
                data.1.as_mut_slice(),
                self.file_handler(),
            )?;
        }

        self.storage.write_file_from_path(
            &staging.path().to_string_lossy(),
            &paths.filename,
            self.file_handler(),
        )?;
        // Local: renamed into place, nothing left. S3: uploaded, the copy goes.
        drop(staging);

        // Read chapters and embed tags BEFORE transcoding. Opus has no
        // id3/mp4-atom metadata, and transcoding would also delete the
        // source file we need to read chapters from. Doing this first means
        // chapters are preserved in the DB even when the source is removed
        // by the transcode step below.
        // A video is not tagged: tagging an MP4 can load the whole file into
        // memory, which a video of several GB must not do.
        let tagged = if video_download {
            Ok(vec![])
        } else {
            self.tag_file(&paths, episode, podcast, &settings)
        };
        match tagged {
            Ok(chapters) => {
                tracing::info!("Inserting chapters for episode {}", episode.id);
                for chapter in &chapters {
                    if let Err(err) = self.catalog.save_chapter(episode, chapter) {
                        tracing::error!(
                            "Error while saving chapter for episode {}: {}",
                            episode.id,
                            err
                        );
                    }
                }
            }
            Err(err) => tracing::error!("Error handling metadata insertion: {err:?}"),
        }

        // SponsorBlock: fetch + store segments for YouTube-sourced episodes.
        // Non-fatal — must never fail the download.
        match self.fetch_sponsor_segments(episode, episode.youtube_video_id.clone()) {
            Ok(n) if n > 0 => {
                tracing::info!(
                    "Stored {n} SponsorBlock segments for episode {}",
                    episode.id
                );
            }
            Ok(_) => {}
            Err(err) => {
                tracing::warn!(
                    "SponsorBlock fetch failed for episode {}: {err}",
                    episode.id
                );
            }
        }

        // The feed's itunes:duration can be shorter than the file (dynamic ad
        // insertion), so prefer the real duration. Non-fatal — must never fail
        // the download.
        self.sync_duration_with_file(episode, &paths.filename);

        let final_episode_path = if settings.auto_transcode_opus && !video_download {
            match crate::audio::convert::transcode_to_opus(
                &paths.filename,
                loudness_filter.as_deref(),
            ) {
                Ok(opus_path) => opus_path,
                Err(e) => {
                    tracing::warn!("Opus transcoding failed, keeping original file: {e}");
                    paths.filename.clone()
                }
            }
        } else {
            paths.filename.clone()
        };

        // Jellyfin/Kodi NFO sidecar files (non-fatal). Uses the FINAL media path
        // so the per-episode .nfo basename matches the audio file even after
        // Opus transcoding.
        self.nfo
            .regenerate_for_episode(podcast, episode, &final_episode_path);

        let recorded_path = |path: &str| {
            if *self.file_handler() == FileHandlerType::Local {
                Path::new(path)
                    .strip_prefix(&podcast.directory_name)
                    .map_or_else(
                        |_| path.to_string(),
                        |relative| {
                            std::path::PathBuf::from(&podcast.directory_name)
                                .join(relative.to_string_lossy().as_ref())
                                .to_string_lossy()
                                .into_owned()
                        },
                    )
            } else {
                path.to_string()
            }
        };
        let recorded_image_path = image_written.then(|| recorded_path(&paths.image_filename));
        let recorded_episode_path = recorded_path(&final_episode_path);

        self.files.set_paths(
            &episode.id,
            recorded_image_path.as_deref(),
            &recorded_episode_path,
        )
    }

    /// Rewrites the tags of an episode downloaded earlier (after its
    /// settings changed) and stores the chapters found in its file.
    pub fn retag(&self, episode: &MediaEpisode, podcast: &MediaPodcast) -> Result<(), CustomError> {
        let settings = self.settings.for_podcast(&podcast.id)?;
        let paths = FilenameBuilderReturn::new(
            episode.file.file_episode_path.clone().unwrap_or_default(),
            episode.file.file_image_path.clone().unwrap_or_default(),
        );
        for chapter in self.tag_file(&paths, episode, podcast, &settings)? {
            if let Err(err) = self.catalog.save_chapter(episode, &chapter) {
                tracing::error!(
                    "Error while saving chapter for episode {}: {}",
                    episode.id,
                    err
                );
            }
        }
        Ok(())
    }

    /// Tags the downloaded file with the episode's metadata and returns the
    /// chapters embedded in it. Files on S3 are left alone. A failure to
    /// tag is logged; only an unreadable or unsupported file is an error.
    pub fn tag_file(
        &self,
        paths: &FilenameBuilderReturn,
        episode: &MediaEpisode,
        podcast: &MediaPodcast,
        settings: &MediaSettings,
    ) -> Result<Vec<Chapter>, CustomError> {
        if *self.file_handler() == FileHandlerType::S3 {
            return Ok(vec![]);
        }

        let format = TagFormat::of_file(&paths.filename)?;
        let chapters = format.read_chapters(&paths.filename)?;
        let written = self
            .episode_tags(episode, podcast, settings)
            .and_then(|tags| {
                format.write(
                    &paths.filename,
                    &paths.image_filename,
                    &tags,
                    &mut |numbered| self.catalog.set_numbered(episode, numbered),
                )
            });
        if let Err(err) = written {
            tracing::error!("Error updating metadata: {err:?}");
        }
        Ok(chapters)
    }

    /// What goes into the file's tags.
    fn episode_tags(
        &self,
        episode: &MediaEpisode,
        podcast: &MediaPodcast,
        settings: &MediaSettings,
    ) -> Result<EpisodeTags, CustomError> {
        let index = self
            .catalog
            .position_of_episode(&episode.podcast_id, &episode.date_of_recording)?
            + settings.first_episode_number;
        let track_number = self
            .catalog
            .track_number(&podcast.id, &episode.date_of_recording)
            .inspect_err(|e| tracing::error!("Error getting track number: {e:?}"))
            .ok();
        Ok(EpisodeTags {
            title: crate::rules::resolve_episode_title(
                &episode.name,
                episode.episode_numbering_processed,
                settings.numbering,
                index,
            ),
            artist: podcast.author.clone(),
            album: podcast.name.clone(),
            genre: podcast.keywords.clone(),
            language: podcast.language.clone(),
            comment: episode.description.clone(),
            date_of_recording: episode.date_of_recording.clone(),
            track_number,
        })
    }

    /// The name of the episode's file (and directory), without extension.
    pub fn episode_stem(
        &self,
        episode: &MediaEpisode,
        settings: &MediaSettings,
    ) -> Result<String, CustomError> {
        if settings.use_existing_filename
            && let Some(filename) = crate::naming::filename_of_url(&episode.url)
        {
            return Ok(filename);
        }
        let episode_number = self
            .catalog
            .position_of_episode(&episode.podcast_id, &episode.date_of_recording)?
            + settings.first_episode_number;
        // Counted from 0 the width stays that of the episode count, so the
        // names of existing files don't change.
        let widest_number = self.catalog.episode_count(&episode.podcast_id)?
            + settings.first_episode_number.saturating_sub(1);
        crate::naming::episode_file_stem(
            &settings.naming,
            &EpisodeNaming {
                name: episode.name.clone(),
                date_of_recording: episode.date_of_recording.clone(),
                guid: episode.guid.clone(),
                url: episode.url.clone(),
                description: episode.description.clone(),
                total_time: episode.total_time,
            },
            episode_number as i64,
            Some(widest_number),
        )
    }

    /// Fetches and stores the episode's SponsorBlock segments from
    /// synchronous code, whatever async context the caller runs in.
    pub(crate) fn fetch_sponsor_segments(
        &self,
        episode: &MediaEpisode,
        youtube_video_id: Option<String>,
    ) -> Result<usize, CustomError> {
        let sponsorblock = self.sponsorblock.clone();
        let episode_id = episode.id.clone();
        let duration_secs = i64::from(episode.total_time);
        common_infrastructure::background::run_isolated("sponsorblock-fetch", move || async move {
            sponsorblock
                .fetch_and_store(EpisodeToCheck {
                    episode_id: &episode_id,
                    youtube_video_id: youtube_video_id.as_deref(),
                    duration_secs,
                })
                .await
        })
    }

    fn sync_duration_with_file(&self, episode: &MediaEpisode, file_path: &str) {
        let duration = match self.probe.duration(file_path) {
            Ok(duration) => duration,
            Err(err) => {
                tracing::debug!("Could not probe duration of episode {}: {err}", episode.id);
                return;
            }
        };
        if let Some(total_time) = crate::rules::duration_to_store(episode.total_time, duration)
            && let Err(err) = self.catalog.set_duration(episode, total_time)
        {
            tracing::warn!("Could not update duration of episode {}: {err}", episode.id);
        }
    }
}

/// A directory for the episode's files that doesn't exist yet: `base_path`,
/// or `base_path-<n>`.
pub(crate) fn episode_directory_available(
    storage: &FileHandleWrapper,
    base_path: &str,
    podcast: &MediaPodcast,
) -> Result<String, CustomError> {
    let download_location =
        resolve_file_handler_type(podcast.download_location.clone(), storage.default_handler());

    create_available_directory(
        base_path,
        |path| storage.path_exists(path, FileRequest::Directory, &download_location),
        |path| storage.path_exists(path, FileRequest::NoopS3, &download_location),
        |path| storage.create_dir(path, &download_location),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::{EpisodeFile, EpisodeFileRepository};
    use crate::naming::NamingRules;
    use crate::sponsorblock::{
        MarkedAd, SkipPreferences, SponsorSegment, SponsorblockClient, SponsorblockRepository,
        SponsorblockSwitch,
    };
    use common_infrastructure::ytdlp::DownloadQuality;
    use podfetch_kernel::UserId;
    use std::collections::HashMap;
    use std::sync::Mutex;

    // ── Fakes ────────────────────────────────────────────────────────────

    #[derive(Default)]
    struct FakeCatalog {
        cover_downloaded: std::sync::atomic::AtomicBool,
        numbered: Mutex<Vec<bool>>,
        durations: Mutex<Vec<i32>>,
        chapters: Mutex<usize>,
    }

    impl Catalog for FakeCatalog {
        fn podcast(&self, _: &str) -> Result<MediaPodcast, CustomError> {
            unreachable!("the download gets the podcast passed in")
        }
        fn episodes_of_podcast(&self, _: &str) -> Result<Vec<MediaEpisode>, CustomError> {
            Ok(vec![])
        }
        fn latest_episodes(&self, _: &str, _: i32) -> Result<Vec<MediaEpisode>, CustomError> {
            Ok(vec![])
        }
        fn position_of_episode(&self, _: &str, _: &str) -> Result<usize, CustomError> {
            Ok(3)
        }
        fn episode_count(&self, _: &str) -> Result<usize, CustomError> {
            Ok(10)
        }
        fn track_number(&self, _: &str, _: &str) -> Result<i64, CustomError> {
            Ok(3)
        }
        fn podcast_cover_downloaded(&self, _: &str) -> bool {
            self.cover_downloaded
                .load(std::sync::atomic::Ordering::SeqCst)
        }
        fn set_numbered(&self, _: &MediaEpisode, numbered: bool) -> Result<(), CustomError> {
            self.numbered.lock().unwrap().push(numbered);
            Ok(())
        }
        fn set_duration(&self, _: &MediaEpisode, seconds: i32) -> Result<(), CustomError> {
            self.durations.lock().unwrap().push(seconds);
            Ok(())
        }
        fn save_chapter(&self, _: &MediaEpisode, _: &Chapter) -> Result<(), CustomError> {
            *self.chapters.lock().unwrap() += 1;
            Ok(())
        }
        fn set_podcast_image(&self, _: &MediaPodcast, _: &str) -> Result<(), CustomError> {
            Ok(())
        }
    }

    struct FixedSettings(MediaSettings);

    impl MediaSettingsSource for FixedSettings {
        fn for_podcast(&self, _: &str) -> Result<MediaSettings, CustomError> {
            Ok(self.0.clone())
        }
        fn max_parallel_downloads(&self) -> Result<usize, CustomError> {
            Ok(1)
        }
    }

    struct FixedDuration(f64);

    impl DurationProbe for FixedDuration {
        fn duration(&self, _: &str) -> Result<f64, CustomError> {
            Ok(self.0)
        }
    }

    #[derive(Default)]
    struct MemoryFiles(Mutex<HashMap<String, EpisodeFile>>);

    impl EpisodeFileRepository for MemoryFiles {
        fn find(&self, episode_id: &str) -> Result<Option<EpisodeFile>, CustomError> {
            Ok(self.0.lock().unwrap().get(episode_id).cloned())
        }
        fn modify(
            &self,
            episode_id: &str,
            change: &mut dyn FnMut(&mut EpisodeFile),
        ) -> Result<(), CustomError> {
            let mut files = self.0.lock().unwrap();
            let file = files
                .entry(episode_id.to_string())
                .or_insert_with(|| EpisodeFile::none(episode_id));
            change(file);
            Ok(())
        }
        fn forget(&self, _: &[String]) -> Result<(), CustomError> {
            unreachable!("downloads don't forget files")
        }
        fn find_many(&self, _: &[String]) -> Result<Vec<EpisodeFile>, CustomError> {
            unreachable!("downloads look files up one at a time")
        }
        fn find_by_path(&self, _: &str) -> Result<Option<EpisodeFile>, CustomError> {
            unreachable!("downloads don't look files up by path")
        }
        fn audio_below(&self, directory: &str) -> Result<Vec<(String, String)>, CustomError> {
            Ok(self
                .0
                .lock()
                .unwrap()
                .values()
                .filter_map(|file| Some((file.episode_id.clone(), file.file_episode_path.clone()?)))
                .filter(|(_, path)| path.starts_with(directory))
                .collect())
        }
        fn select(&self, _: &crate::files::FileSelection) -> Result<Vec<String>, CustomError> {
            unreachable!("downloads don't select files")
        }
    }

    struct NoSegments;

    impl SponsorblockRepository for NoSegments {
        fn replace_segments(&self, _: &str, _: &[SponsorSegment]) -> Result<(), CustomError> {
            Ok(())
        }
        fn forget_segments(&self, _: &[String]) -> Result<(), CustomError> {
            unreachable!("downloads don't forget segments")
        }
        fn segments(&self, _: &str) -> Result<Vec<SponsorSegment>, CustomError> {
            Ok(vec![])
        }
        fn preferences(&self, _: UserId) -> Result<Option<SkipPreferences>, CustomError> {
            Ok(None)
        }
        fn save_preferences(&self, _: UserId, _: &SkipPreferences) -> Result<(), CustomError> {
            Ok(())
        }
        fn delete_preferences(&self, _: UserId) -> Result<(), CustomError> {
            Ok(())
        }
        fn add_marked_ad(&self, _: &MarkedAd) -> Result<(), CustomError> {
            Ok(())
        }
        fn marked_ads(&self, _: &str) -> Result<Vec<MarkedAd>, CustomError> {
            Ok(vec![])
        }
        fn delete_marked_ad(&self, _: &str) -> Result<bool, CustomError> {
            Ok(false)
        }
        fn forget_marked_ads(&self, _: &str) -> Result<(), CustomError> {
            Ok(())
        }
    }

    struct Off;

    impl SponsorblockSwitch for Off {
        fn enabled(&self) -> Result<bool, CustomError> {
            Ok(false)
        }
    }

    struct Fixture {
        downloader: Downloader,
        catalog: Arc<FakeCatalog>,
        files: Arc<EpisodeFileService>,
    }

    fn settings() -> MediaSettings {
        MediaSettings {
            naming: NamingRules::default(),
            cover_filename: "image".to_string(),
            numbering: true,
            ..MediaSettings::default()
        }
    }

    fn fixture(settings: MediaSettings) -> Fixture {
        fixture_with(settings, EnvironmentService::new())
    }

    fn fixture_with(settings: MediaSettings, mut environment: EnvironmentService) -> Fixture {
        let catalog = Arc::new(FakeCatalog::default());
        let media_settings: Arc<dyn MediaSettingsSource> = Arc::new(FixedSettings(settings));
        let files = Arc::new(EpisodeFileService::new(Arc::new(MemoryFiles::default())));
        let nfo = Arc::new(NfoWriter::new(
            catalog.clone(),
            media_settings.clone(),
            FileHandleWrapper::local(),
        ));
        let sponsorblock = Arc::new(SponsorblockService::new(
            Arc::new(NoSegments),
            SponsorblockClient::with_base_url(reqwest::Client::new(), "http://unused"),
            Arc::new(Off),
        ));
        environment.default_file_handler = FileHandlerType::Local;
        environment.proxy_url = None;
        let downloader = Downloader::new(
            Arc::new(environment),
            catalog.clone(),
            media_settings,
            files.clone(),
            sponsorblock,
            nfo,
            Arc::new(FixedDuration(1594.4)),
        );
        Fixture {
            downloader,
            catalog,
            files,
        }
    }

    /// An MP3 with an empty ID3 tag: enough to detect and tag.
    fn mp3_bytes() -> Vec<u8> {
        let dir = std::env::temp_dir().join(format!("podfetch-dl-src-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("source.mp3");
        std::fs::write(&path, [0xFF, 0xFB, 0x90, 0x00]).unwrap();
        id3::Tag::new()
            .write_to_path(&path, id3::Version::Id3v24)
            .unwrap();
        let bytes = std::fs::read(&path).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        bytes
    }

    /// Serves the audio and a cover on its own thread (the download uses
    /// blocking HTTP); returns the base URL.
    fn serve(audio: Vec<u8>) -> String {
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .unwrap();
            runtime.block_on(async move {
                let app = axum::Router::new()
                    .route(
                        "/episode.mp3",
                        axum::routing::get(move || {
                            let audio = audio.clone();
                            async move { audio }
                        }),
                    )
                    .route(
                        "/cover.jpg",
                        axum::routing::get(|| async { b"jpeg bytes".to_vec() }),
                    );
                let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
                tx.send(listener.local_addr().unwrap()).unwrap();
                let _ = axum::serve(listener, app).await;
            });
        });
        format!("http://{}", rx.recv().unwrap())
    }

    fn podcast(directory: &Path) -> MediaPodcast {
        MediaPodcast {
            id: "p1".to_string(),
            directory_id: "feed-1".to_string(),
            name: "Podcast".to_string(),
            directory_name: directory.to_str().unwrap().to_string(),
            author: Some("Author".to_string()),
            download_location: Some("Local".to_string()),
            ..MediaPodcast::default()
        }
    }

    fn episode(base_url: &str) -> MediaEpisode {
        MediaEpisode {
            id: "e1".to_string(),
            episode_id: "feed-e1".to_string(),
            podcast_id: "p1".to_string(),
            name: "Episode".to_string(),
            url: format!("{base_url}/episode.mp3"),
            image_url: format!("{base_url}/cover.jpg"),
            date_of_recording: "2025-01-02T10:30:00+01:00".to_string(),
            description: "About".to_string(),
            total_time: 1397,
            ..MediaEpisode::default()
        }
    }

    fn podcast_dir() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("podfetch-dl-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_download_stores_tags_and_records_the_episode() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(settings());

        f.downloader
            .download(&episode(&base_url), &podcast(&dir))
            .unwrap();

        let audio = dir.join("Episode/podcast.mp3");
        let image = dir.join("Episode/image.jpg");
        assert!(audio.exists(), "audio stored in the episode directory");
        assert_eq!(std::fs::read(&image).unwrap(), b"jpeg bytes");

        let file = f.files.file("e1").unwrap();
        assert_eq!(file.file_episode_path.as_deref(), audio.to_str());
        assert_eq!(file.file_image_path.as_deref(), image.to_str());

        let tag = id3::Tag::read_from_path(&audio).unwrap();
        use id3::TagLike;
        assert_eq!(tag.title(), Some("3 - Episode"));
        assert_eq!(tag.artist(), Some("Author"));
        assert_eq!(tag.track(), Some(3));
        assert_eq!(*f.catalog.numbered.lock().unwrap(), [true]);
        assert_eq!(*f.catalog.durations.lock().unwrap(), [1594]);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn one_cover_for_all_episodes_skips_the_episode_image() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(MediaSettings {
            use_one_cover: true,
            direct_paths: true,
            ..settings()
        });

        f.downloader
            .download(&episode(&base_url), &podcast(&dir))
            .unwrap();

        assert!(dir.join("Episode.mp3").exists(), "direct path");
        assert!(!dir.join("Episode.jpg").exists());
        assert_eq!(f.files.file("e1").unwrap().file_image_path, None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Files a download leaves in the podcast's folder while it runs.
    fn staging_files(dir: &Path) -> Vec<String> {
        let Ok(entries) = std::fs::read_dir(dir) else {
            return Vec::new();
        };
        entries
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.starts_with(".podfetch-"))
            .collect()
    }

    #[test]
    fn an_episode_is_staged_in_its_podcast_folder_and_nothing_is_left_behind() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let staging = Staging::in_directory(&dir).unwrap();
        assert_eq!(
            staging.path().parent(),
            Some(dir.as_path()),
            "same disk as the episode"
        );
        drop(staging);
        let f = fixture(settings());

        f.downloader
            .download(&episode(&base_url), &podcast(&dir))
            .unwrap();

        assert!(dir.join("Episode/podcast.mp3").exists());
        assert_eq!(staging_files(&dir), Vec::<String>::new());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_error_page_fails_the_download_and_leaves_nothing() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(settings());
        let missing = MediaEpisode {
            url: format!("{base_url}/gone.mp3"),
            ..episode(&base_url)
        };

        assert!(
            f.downloader.download(&missing, &podcast(&dir)).is_err(),
            "a 404 is no episode"
        );
        assert!(f.files.file("e1").unwrap().is_empty());
        assert!(!dir.join("Episode").exists());
        assert_eq!(staging_files(&dir), Vec::<String>::new());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_staged_file_is_removed_when_the_download_stops() {
        let dir = podcast_dir();
        let staging = Staging::in_directory(&dir).unwrap();
        std::fs::write(staging.path(), b"half an episode").unwrap();
        let path = staging.path().to_path_buf();

        drop(staging);

        assert!(!path.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A stand-in for yt-dlp: it writes a copy of an MP3 to `<id>.<container>`
    /// (the `--merge-output-format`, or mp3 without one), prints the path like
    /// `--print after_move:filepath`, and keeps the arguments it was given.
    #[cfg(unix)]
    fn fake_ytdlp(dir: &Path, source: &[u8]) -> std::path::PathBuf {
        use std::os::unix::fs::PermissionsExt;
        std::fs::create_dir_all(dir).unwrap();
        std::fs::write(dir.join("source.mp3"), source).unwrap();
        let script = dir.join("yt-dlp");
        std::fs::write(
            &script,
            r#"#!/bin/sh
printf '%s\n' "$@" > "$0.args"
ext=mp3
folder=.
while [ $# -gt 0 ]; do
  case "$1" in
    --merge-output-format) ext="$2";;
    --output) folder=$(dirname "$2");;
  esac
  shift
done
cp "$(dirname "$0")/source.mp3" "$folder/abc.$ext"
echo "$folder/abc.$ext"
"#,
        )
        .unwrap();
        std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
        script
    }

    #[cfg(unix)]
    fn youtube_download(
        quality: DownloadQuality,
        opus: bool,
        source: &[u8],
    ) -> (std::path::PathBuf, Vec<String>, Fixture, std::path::PathBuf) {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let tools = dir.with_file_name(format!("tools-{}", uuid::Uuid::new_v4()));
        let program = fake_ytdlp(&tools, source);
        let mut environment = EnvironmentService::new();
        environment.yt_dlp_path = program.to_string_lossy().into_owned();
        let f = fixture_with(
            MediaSettings {
                download_quality: quality,
                auto_transcode_opus: opus,
                ..settings()
            },
            environment,
        );
        let watch = MediaEpisode {
            url: "https://www.youtube.com/watch?v=abcdefghijk".to_string(),
            ..episode(&base_url)
        };

        f.downloader.download(&watch, &podcast(&dir)).unwrap();

        let args = std::fs::read_to_string(tools.join("yt-dlp.args"))
            .unwrap()
            .lines()
            .map(str::to_string)
            .collect();
        (dir, args, f, tools)
    }

    #[cfg(unix)]
    #[test]
    fn a_youtube_video_is_downloaded_as_a_video_when_the_podcast_asks_for_one() {
        let (dir, args, f, tools) =
            youtube_download(DownloadQuality::Video720, false, &mp3_bytes());

        assert!(args.contains(&"bv*[height<=720]+ba/b[height<=720]".to_string()));
        assert!(args.contains(&"mp4".to_string()));
        let stored = f.files.file("e1").unwrap().file_episode_path.unwrap();
        assert!(stored.ends_with("podcast.mp4"), "kept as a video: {stored}");
        assert!(Path::new(&stored).exists());
        assert_eq!(staging_files(&dir), Vec::<String>::new());
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&tools);
    }

    #[cfg(unix)]
    #[test]
    fn a_video_is_not_tagged_but_audio_is() {
        let (video_dir, _, video, video_tools) =
            youtube_download(DownloadQuality::Video1080, true, &mp3_bytes());
        let (audio_dir, _, audio, audio_tools) =
            youtube_download(DownloadQuality::Audio, false, &mp3_bytes());

        let title = |f: &Fixture| {
            let stored = f.files.file("e1").unwrap().file_episode_path.unwrap();
            id3::Tag::read_from_path(stored)
                .ok()
                .and_then(|tag| id3::TagLike::title(&tag).map(str::to_string))
        };
        // The title comes with the episode number: "3 - Episode".
        assert!(
            title(&audio).is_some_and(|title| title.ends_with("Episode")),
            "audio is tagged"
        );
        assert_eq!(title(&video), None, "a video file is left as downloaded");
        for dir in [video_dir, audio_dir, video_tools, audio_tools] {
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    /// A real, playable MP3 of a third of a second, made by ffmpeg; `None`
    /// when ffmpeg is not installed.
    #[cfg(unix)]
    fn playable_mp3() -> Option<Vec<u8>> {
        tone("sine=duration=0.3")
    }

    /// An MP3 of an ffmpeg `lavfi` source.
    #[cfg(unix)]
    fn tone(source: &str) -> Option<Vec<u8>> {
        let path = std::env::temp_dir().join(format!("podfetch-tone-{}.mp3", uuid::Uuid::new_v4()));
        let made = std::process::Command::new("ffmpeg")
            .args(["-loglevel", "error", "-f", "lavfi", "-i", source, "-y"])
            .arg(&path)
            .status()
            .is_ok_and(|status| status.success());
        let bytes = made.then(|| std::fs::read(&path).ok()).flatten();
        let _ = std::fs::remove_file(&path);
        bytes
    }

    #[cfg(unix)]
    #[test]
    fn a_video_is_never_turned_into_opus_which_would_drop_the_picture() {
        let Some(tone) = playable_mp3() else {
            eprintln!("skipped: ffmpeg is not installed");
            return;
        };
        let (video_dir, _, video, video_tools) =
            youtube_download(DownloadQuality::Video1080, true, &tone);
        let (audio_dir, _, audio, audio_tools) =
            youtube_download(DownloadQuality::Audio, true, &tone);

        let stored = |f: &Fixture| f.files.file("e1").unwrap().file_episode_path.unwrap();
        assert!(
            stored(&audio).ends_with(".opus"),
            "audio is transcoded when asked: {}",
            stored(&audio)
        );
        assert!(
            stored(&video).ends_with("podcast.mp4"),
            "a video stays as it is: {}",
            stored(&video)
        );
        assert!(Path::new(&stored(&video)).exists());
        for dir in [video_dir, audio_dir, video_tools, audio_tools] {
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    #[cfg(unix)]
    #[test]
    fn without_a_choice_a_youtube_video_is_only_downloaded_as_audio() {
        let (dir, args, f, tools) = youtube_download(DownloadQuality::Audio, false, &mp3_bytes());

        assert!(args.contains(&common_infrastructure::ytdlp::AUDIO_FORMAT.to_string()));
        assert!(!args.iter().any(|arg| arg == "--merge-output-format"));
        let stored = f.files.file("e1").unwrap().file_episode_path.unwrap();
        assert!(stored.ends_with("podcast.mp3"), "{stored}");
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&tools);
    }

    #[test]
    fn leftovers_of_killed_downloads_are_removed_once_a_day_old() {
        let dir = podcast_dir();
        std::fs::create_dir_all(dir.join(".podfetch-yt-old")).unwrap();
        std::fs::write(dir.join(".podfetch-yt-old/audio.webm"), b"x").unwrap();
        for name in [
            ".podfetch-download-old.part",
            ".podfetch-download-new.part",
            "episode.mp3",
        ] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        let two_days_ago =
            std::time::SystemTime::now() - std::time::Duration::from_secs(2 * 24 * 60 * 60);
        for old in [
            ".podfetch-yt-old",
            ".podfetch-download-old.part",
            "episode.mp3",
        ] {
            std::fs::File::open(dir.join(old))
                .unwrap()
                .set_modified(two_days_ago)
                .unwrap();
        }

        let staging = Staging::in_directory(&dir).unwrap();
        drop(staging);

        let mut left: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect();
        left.sort();
        assert_eq!(left, vec![".podfetch-download-new.part", "episode.mp3"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_episode_without_an_image_of_its_own_gets_no_copy_of_the_podcast_cover() {
        // Feed sync gives such an episode the podcast's cover URL (#2470).
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(settings());
        f.catalog
            .cover_downloaded
            .store(true, std::sync::atomic::Ordering::SeqCst);
        let mut podcast = podcast(&dir);
        podcast.original_image_url = format!("{base_url}/cover.jpg");

        f.downloader
            .download(&episode(&base_url), &podcast)
            .unwrap();

        assert!(dir.join("Episode/podcast.mp3").exists());
        assert!(
            !dir.join("Episode/image.jpg").exists(),
            "no copy of the cover"
        );
        assert_eq!(f.files.file("e1").unwrap().file_image_path, None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_episode_with_an_image_of_its_own_still_gets_it() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(settings());
        f.catalog
            .cover_downloaded
            .store(true, std::sync::atomic::Ordering::SeqCst);
        let mut podcast = podcast(&dir);
        podcast.original_image_url = format!("{base_url}/another-cover.jpg");

        f.downloader
            .download(&episode(&base_url), &podcast)
            .unwrap();

        assert_eq!(
            std::fs::read(dir.join("Episode/image.jpg")).unwrap(),
            b"jpeg bytes"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Downloads a quiet tone with loudness normalisation on; returns the
    /// folder and the stored file. `None` without ffmpeg.
    #[cfg(unix)]
    fn download_quiet_episode(opus: bool) -> Option<(std::path::PathBuf, String)> {
        let base_url = serve(tone("sine=duration=3,volume=-15dB")?);
        let dir = podcast_dir();
        let f = fixture(MediaSettings {
            normalize_loudness: true,
            auto_transcode_opus: opus,
            ..settings()
        });

        f.downloader
            .download(&episode(&base_url), &podcast(&dir))
            .unwrap();

        let stored = f.files.file("e1").unwrap().file_episode_path.unwrap();
        Some((dir, stored))
    }

    #[cfg(unix)]
    #[test]
    fn a_quiet_episode_is_stored_louder_whether_it_stays_mp3_or_becomes_opus() {
        for (opus, extension) in [(false, ".mp3"), (true, ".opus")] {
            let Some((dir, stored)) = download_quiet_episode(opus) else {
                return;
            };

            assert!(stored.ends_with(extension), "{stored}");
            assert_eq!(
                crate::audio::loudness::normalizing_filter(Path::new(&stored)).unwrap(),
                None,
                "{stored} is at the target loudness"
            );
            assert_eq!(staging_files(&dir), Vec::<String>::new());
            let _ = std::fs::remove_dir_all(&dir);
        }
    }

    #[test]
    fn an_episode_ffmpeg_cannot_read_is_stored_as_downloaded() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(MediaSettings {
            normalize_loudness: true,
            ..settings()
        });

        f.downloader
            .download(&episode(&base_url), &podcast(&dir))
            .unwrap();

        assert!(dir.join("Episode/podcast.mp3").exists());
        assert_eq!(staging_files(&dir), Vec::<String>::new());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_failed_download_records_nothing() {
        let dir = podcast_dir();
        let f = fixture(settings());
        let unreachable = episode("http://127.0.0.1:9");

        assert!(f.downloader.download(&unreachable, &podcast(&dir)).is_err());
        assert!(f.files.file("e1").unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    // Regression: when auto_transcode_opus deletes the source mp3 before
    // tagging runs, tagging used to `.unwrap()` the missing-file error,
    // panicking the download thread. That panic skipped recording the
    // download, so the next polling cycle re-downloaded and re-transcoded
    // the episode, looping forever (issue #2074).
    #[test]
    fn tagging_a_missing_file_is_an_error_not_a_panic() {
        let f = fixture(settings());
        let tmp = std::env::temp_dir().join(format!(
            "podfetch-handle-metadata-missing-{}",
            std::process::id()
        ));
        let paths = FilenameBuilderReturn::new(
            tmp.join("does-not-exist.mp3")
                .to_string_lossy()
                .into_owned(),
            tmp.join("does-not-exist.jpg")
                .to_string_lossy()
                .into_owned(),
        );

        let result = f.downloader.tag_file(
            &paths,
            &MediaEpisode::default(),
            &MediaPodcast::default(),
            &settings(),
        );

        assert!(result.is_err());
    }

    fn direct(id: &str, base_url: &str) -> MediaEpisode {
        MediaEpisode {
            id: id.to_string(),
            episode_id: format!("feed-{id}"),
            ..episode(base_url)
        }
    }

    /// Settings under which the files of all episodes share one directory.
    fn direct_settings() -> MediaSettings {
        MediaSettings {
            direct_paths: true,
            use_existing_filename: true,
            ..settings()
        }
    }

    #[test]
    fn episodes_with_the_same_file_name_do_not_overwrite_each_other() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(direct_settings());
        for id in ["e1", "e2", "e3"] {
            f.downloader
                .download(&direct(id, &base_url), &podcast(&dir))
                .unwrap();
        }

        let path = |id: &str| f.files.file(id).unwrap().file_episode_path.unwrap();
        let name = |id: &str| {
            let path = path(id);
            assert!(Path::new(&path).exists(), "{path}");
            Path::new(&path)
                .file_name()
                .unwrap()
                .to_string_lossy()
                .into_owned()
        };
        assert_eq!(
            ["e1", "e2", "e3"].map(name),
            ["episode.mp3", "episode-1.mp3", "episode-2.mp3"]
        );

        // Downloading one again replaces its own file only.
        f.downloader
            .download(&direct("e2", &base_url), &podcast(&dir))
            .unwrap();
        assert_eq!(name("e2"), "episode-1.mp3");

        // It keeps its name even when the plain one has become free.
        f.files.clear_download("e1").unwrap();
        f.downloader
            .download(&direct("e2", &base_url), &podcast(&dir))
            .unwrap();
        assert_eq!(name("e2"), "episode-1.mp3");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Before this was prevented, the episodes were recorded with one file.
    #[test]
    fn an_episode_that_lost_its_file_gets_one_of_its_own_again() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(direct_settings());
        let shared = dir.join("episode.mp3").to_string_lossy().into_owned();
        std::fs::write(&shared, b"audio of e2").unwrap();
        for id in ["e1", "e2"] {
            f.files.set_paths(id, None, &shared).unwrap();
        }

        f.downloader
            .download(&direct("e1", &base_url), &podcast(&dir))
            .unwrap();

        let path = f.files.file("e1").unwrap().file_episode_path.unwrap();
        assert!(path.ends_with("episode-1.mp3"), "{path}");
        assert_eq!(std::fs::read(&shared).unwrap(), b"audio of e2");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_a_numbered_variant_counts_as_the_own_name() {
        let own = |path| own_stem(path, "podcasts/P", "audio");
        assert_eq!(own("podcasts/P/audio.mp3").as_deref(), Some("audio"));
        assert_eq!(
            own("podcasts\\P\\audio-12.opus").as_deref(),
            Some("audio-12")
        );
        assert_eq!(own("podcasts/P/audio-book.mp3"), None);
        assert_eq!(own("podcasts/P/audio/podcast.mp3"), None);
        assert_eq!(own("podcasts/P/other.mp3"), None);
    }

    #[test]
    fn episodes_downloaded_at_the_same_time_do_not_overwrite_each_other() {
        let base_url = serve(mp3_bytes());
        let dir = podcast_dir();
        let f = fixture(direct_settings());
        let ids: Vec<String> = (0..6).map(|n| format!("e{n}")).collect();
        std::thread::scope(|scope| {
            for id in &ids {
                scope.spawn(|| {
                    f.downloader
                        .download(&direct(id, &base_url), &podcast(&dir))
                        .unwrap();
                });
            }
        });

        let paths: std::collections::HashSet<String> = ids
            .iter()
            .map(|id| f.files.file(id).unwrap().file_episode_path.unwrap())
            .collect();
        assert_eq!(paths.len(), ids.len());
        assert!(paths.iter().all(|path| Path::new(path).exists()));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// The fixture's episode is the fourth oldest of ten.
    fn numbered_from(first_episode_number: usize) -> (String, String) {
        let mut settings = MediaSettings {
            numbering: true,
            first_episode_number,
            ..settings()
        };
        settings.naming.episode_format = "{episodeNumber}".to_string();
        let f = fixture(settings.clone());
        let episode = episode("https://example.com/feed");
        let stem = f.downloader.episode_stem(&episode, &settings).unwrap();
        let tags = f
            .downloader
            .episode_tags(&episode, &podcast(&std::env::temp_dir()), &settings)
            .unwrap();
        let (title, _) = tags.title.unwrap();
        (stem, title.split(" - ").next().unwrap().to_string())
    }

    #[test]
    fn episodes_are_numbered_from_the_chosen_start() {
        assert_eq!(numbered_from(0), ("03".to_string(), "3".to_string()));
        assert_eq!(numbered_from(1), ("04".to_string(), "4".to_string()));
    }

    #[test]
    fn numbers_are_as_wide_as_the_highest_one_so_files_sort_in_order() {
        // 95 to 104: the fourth is 98.
        assert_eq!(numbered_from(95).0, "098");
    }

    #[test]
    fn existing_file_names_are_used_when_asked() {
        let f = fixture(MediaSettings {
            use_existing_filename: true,
            ..settings()
        });
        let stem = f
            .downloader
            .episode_stem(
                &episode("https://example.com/feed"),
                &f.downloader.settings.for_podcast("p1").unwrap(),
            )
            .unwrap();
        assert_eq!(stem, "episode");
    }
}
