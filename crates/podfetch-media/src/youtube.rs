//! The audio, or the video, of YouTube episodes, through yt-dlp: their enclosure is the
//! video's watch page, which no player can play.

use common_infrastructure::config::EnvironmentService;
use common_infrastructure::error::ErrorSeverity::Warning;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use common_infrastructure::ytdlp::{DownloadQuality, YtDlp};
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

pub use common_infrastructure::youtube::video_of_watch_url;

/// YouTube's stream URLs expire after about six hours; reuse them well before.
const STREAM_URL_LIFETIME: Duration = Duration::from_secs(60 * 60);

static STREAM_URLS: LazyLock<Mutex<HashMap<String, (String, Instant)>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// Whether an episode's enclosure is a YouTube video.
pub fn is_youtube_episode(url: &str) -> bool {
    video_of_watch_url(url).is_some()
}

/// Downloads a YouTube video as `quality` says (its audio, or the picture
/// too) into `destination` without reading the episode into memory; returns
/// its suffix. yt-dlp works in a folder next to `destination`, so the result
/// is renamed, not copied, and stays off a `/tmp` that may live in RAM. A
/// video is large, so this matters more there.
pub fn download_to_path(
    environment: &EnvironmentService,
    watch_url: &str,
    destination: &std::path::Path,
    quality: DownloadQuality,
) -> Result<String, CustomError> {
    let directory = destination
        .parent()
        .map_or_else(std::env::temp_dir, std::path::Path::to_path_buf)
        .join(format!(".podfetch-yt-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&directory).map_err(io_error)?;
    let result = YtDlp::from(environment)
        .download(watch_url, &directory, quality)
        .and_then(|file| {
            let extension = file
                .extension()
                .and_then(|extension| extension.to_str())
                .unwrap_or(if quality.is_video() { "mp4" } else { "m4a" })
                .to_string();
            std::fs::rename(&file, destination)
                .or_else(|_| std::fs::copy(&file, destination).map(|_| ()))
                .map(|_| extension)
                .map_err(io_error)
        });
    let _ = std::fs::remove_dir_all(&directory);
    result
}

/// A direct URL of the video's audio stream, for playing an episode that
/// isn't downloaded. Asked of yt-dlp once an hour per video.
pub fn stream_url(
    environment: &EnvironmentService,
    watch_url: &str,
) -> Result<String, CustomError> {
    let mut cache = STREAM_URLS
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    cache.retain(|_, (_, fetched)| fetched.elapsed() < STREAM_URL_LIFETIME);
    if let Some((url, _)) = cache.get(watch_url) {
        return Ok(url.clone());
    }
    drop(cache);
    let url = YtDlp::from(environment).stream_url(watch_url)?;
    STREAM_URLS
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .insert(watch_url.to_string(), (url.clone(), Instant::now()));
    Ok(url)
}

fn io_error(error: std::io::Error) -> CustomError {
    tracing::error!("YouTube download: {error}");
    CustomErrorInner::Unknown(Warning).into()
}
