//! Fetching episode audio and images over HTTP, and PodFetch's default
//! image for episodes and podcasts without one.

use common_infrastructure::config::EnvironmentService;
use common_infrastructure::error::{
    CustomError, CustomErrorInner, ErrorSeverity, map_io_error, map_reqwest_error,
};
use common_infrastructure::http::{get_async_sync_client, get_sync_client};
use podfetch_storage::{DetermineFileExtensionReturn, FileType};
use reqwest::header::ACCEPT_ENCODING;
use std::fs::File;
use std::io::Write;
use std::path::Path;
use std::thread::sleep;
use std::time::Duration as StdDuration;

const DEFAULT_IMAGE_BYTES: &[u8] = include_bytes!("../../../ui/public/default.jpg");

/// PodFetch's default image as `(suffix, bytes)`.
pub fn default_image() -> (String, Vec<u8>) {
    ("jpg".to_string(), DEFAULT_IMAGE_BYTES.to_vec())
}

/// Time to establish the connection to the feed's server.
const CONNECT_TIMEOUT: StdDuration = StdDuration::from_secs(30);
/// Keepalive probes notice a connection that died mid-download, so a
/// download without a total timeout cannot hang forever.
const TCP_KEEPALIVE: StdDuration = StdDuration::from_secs(60);

/// Client for episode audio and images. reqwest's blocking client cuts every
/// request off after 30 s by default, the body included, which aborted large
/// episodes on slower links with "error decoding response body" (#2438).
/// Downloads take as long as they need; only connecting is bounded.
fn binary_sync_client(
    environment: &EnvironmentService,
) -> Result<reqwest::blocking::Client, CustomError> {
    binary_sync_client_with_timeout(environment, None)
}

fn binary_sync_client_with_timeout(
    environment: &EnvironmentService,
    total_timeout: Option<StdDuration>,
) -> Result<reqwest::blocking::Client, CustomError> {
    get_sync_client(environment)
        .no_gzip()
        .no_brotli()
        .no_deflate()
        .no_zstd()
        .connect_timeout(CONNECT_TIMEOUT)
        .tcp_keepalive(TCP_KEEPALIVE)
        .timeout(total_timeout)
        .build()
        .map_err(map_reqwest_error)
}

fn binary_async_client(environment: &EnvironmentService) -> Result<reqwest::Client, CustomError> {
    get_async_sync_client(environment)
        .no_gzip()
        .no_brotli()
        .no_deflate()
        .no_zstd()
        .build()
        .map_err(map_reqwest_error)
}

fn fetch_bytes_with_retries(
    environment: &EnvironmentService,
    url: &str,
) -> Result<Vec<u8>, CustomError> {
    fetch_bytes_with_retries_using(&binary_sync_client(environment)?, url)
}

fn fetch_bytes_with_retries_using(
    client: &reqwest::blocking::Client,
    url: &str,
) -> Result<Vec<u8>, CustomError> {
    const MAX_RETRIES: usize = 3;
    for attempt in 1..=MAX_RETRIES {
        let result = client
            .get(url)
            .header(ACCEPT_ENCODING, "identity")
            .send()
            .map_err(map_reqwest_error)
            .and_then(|resp| resp.bytes().map_err(map_reqwest_error))
            .map(|bytes| bytes.as_ref().to_vec());

        match result {
            Ok(bytes) => return Ok(bytes),
            Err(err) if attempt == MAX_RETRIES => return Err(err),
            Err(err) => {
                tracing::warn!(
                    "Download attempt {}/{} failed for {}: {}",
                    attempt,
                    MAX_RETRIES,
                    url,
                    err
                );
                sleep(StdDuration::from_millis(250 * attempt as u64));
            }
        }
    }
    Err(CustomErrorInner::Conflict(
        "Download failed after retries".to_string(),
        ErrorSeverity::Error,
    )
    .into())
}

async fn fetch_bytes_with_retries_async(
    environment: &EnvironmentService,
    url: &str,
) -> Result<Vec<u8>, CustomError> {
    const MAX_RETRIES: usize = 3;
    for attempt in 1..=MAX_RETRIES {
        let client = binary_async_client(environment)?;
        let result = match client
            .get(url)
            .header(ACCEPT_ENCODING, "identity")
            .send()
            .await
        {
            Ok(resp) => resp
                .bytes()
                .await
                .map(|bytes| bytes.as_ref().to_vec())
                .map_err(map_reqwest_error),
            Err(err) => Err(map_reqwest_error(err)),
        };

        match result {
            Ok(bytes) => return Ok(bytes),
            Err(err) if attempt == MAX_RETRIES => return Err(err),
            Err(err) => {
                tracing::warn!(
                    "Async download attempt {}/{} failed for {}: {}",
                    attempt,
                    MAX_RETRIES,
                    url,
                    err
                );
                tokio::time::sleep(StdDuration::from_millis(250 * attempt as u64)).await;
            }
        }
    }
    Err(CustomErrorInner::Conflict(
        "Download failed after retries".to_string(),
        ErrorSeverity::Error,
    )
    .into())
}

/// The suffix and bytes of a file whose type was determined from `url`,
/// downloading it unless the type check already fetched it.
pub fn fetch_with_suffix(
    environment: &EnvironmentService,
    dt: DetermineFileExtensionReturn,
    podcast_episode_url: &str,
) -> Result<(String, Vec<u8>), CustomError> {
    match dt {
        DetermineFileExtensionReturn::FileExtension(suffix, bytes) => Ok((suffix, bytes)),
        DetermineFileExtensionReturn::String(suffix) => {
            let resp = fetch_bytes_with_retries(environment, podcast_episode_url)?;
            Ok((suffix, resp))
        }
    }
}

/// Downloads a file without retaining its body in memory.
pub fn fetch_to_path(
    environment: &EnvironmentService,
    dt: DetermineFileExtensionReturn,
    url: &str,
    path: &Path,
) -> Result<String, CustomError> {
    let (suffix, bytes) = match dt {
        DetermineFileExtensionReturn::FileExtension(suffix, bytes) => (suffix, Some(bytes)),
        DetermineFileExtensionReturn::String(suffix) => (suffix, None),
    };

    if let Some(bytes) = bytes {
        File::create(path)
            .and_then(|mut file| file.write_all(&bytes))
            .map_err(|error| {
                map_io_error(
                    error,
                    Some(path.to_string_lossy().into_owned()),
                    ErrorSeverity::Error,
                )
            })?;
        return Ok(suffix);
    }

    const MAX_RETRIES: usize = 3;
    for attempt in 1..=MAX_RETRIES {
        let result = (|| {
            let mut response = binary_sync_client(environment)?
                .get(url)
                .header(ACCEPT_ENCODING, "identity")
                .send()
                .map_err(map_reqwest_error)?;
            let mut file = File::create(path).map_err(|error| {
                map_io_error(
                    error,
                    Some(path.to_string_lossy().into_owned()),
                    ErrorSeverity::Error,
                )
            })?;
            response.copy_to(&mut file).map_err(map_reqwest_error)?;
            Ok::<(), CustomError>(())
        })();

        match result {
            Ok(()) => return Ok(suffix),
            Err(error) if attempt == MAX_RETRIES => return Err(error),
            Err(error) => {
                tracing::warn!(
                    "Download attempt {attempt}/{MAX_RETRIES} failed for {url}: {error}"
                );
            }
        }
    }
    unreachable!()
}

/// Downloads an audio or image response directly to a file. The suffix is
/// determined from the URL or response headers, never by buffering the body.
pub fn stream_to_path(
    environment: &EnvironmentService,
    url: &str,
    file_type: FileType,
    path: &Path,
) -> Result<String, CustomError> {
    let client = binary_sync_client(environment)?;
    let mut response = client
        .get(url)
        .header(ACCEPT_ENCODING, "identity")
        .send()
        .map_err(map_reqwest_error)?;
    let suffix = url
        .parse::<url::Url>()
        .ok()
        .and_then(|parsed| {
            std::path::Path::new(parsed.path())
                .extension()
                .and_then(|extension| extension.to_str())
                .filter(|extension| !extension.is_empty())
                .map(str::to_ascii_lowercase)
        })
        .or_else(|| {
            response
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|value| value.to_str().ok())
                .and_then(|content_type| {
                    let mime = content_type.split(';').next()?.trim().to_ascii_lowercase();
                    match mime.as_str() {
                        "audio/mpeg" | "audio/mp3" => Some("mp3"),
                        "audio/mp4" | "audio/x-m4a" => Some("m4a"),
                        "video/mp4" => Some("mp4"),
                        "audio/aac" => Some("aac"),
                        "audio/ogg" => Some("ogg"),
                        "audio/wav" | "audio/x-wav" | "audio/wave" => Some("wav"),
                        "image/jpeg" => Some("jpg"),
                        "image/png" => Some("png"),
                        _ => None,
                    }
                })
                .map(str::to_string)
        })
        .unwrap_or_else(|| file_type.to_string());
    let mut file = File::create(path).map_err(|error| {
        map_io_error(
            error,
            Some(path.to_string_lossy().into_owned()),
            ErrorSeverity::Error,
        )
    })?;
    response.copy_to(&mut file).map_err(map_reqwest_error)?;
    Ok(suffix)
}

/// [`fetch_with_suffix`] for async callers.
pub async fn fetch_with_suffix_async(
    environment: &EnvironmentService,
    dt: DetermineFileExtensionReturn,
    podcast_episode_url: &str,
) -> Result<(String, Vec<u8>), CustomError> {
    match dt {
        DetermineFileExtensionReturn::FileExtension(suffix, bytes) => Ok((suffix, bytes)),
        DetermineFileExtensionReturn::String(suffix) => {
            let resp = fetch_bytes_with_retries_async(environment, podcast_episode_url).await?;
            Ok((suffix, resp))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    /// Serves `chunks` of an audio file with `pause` between them, like a
    /// slow CDN serving a large episode; returns the URL.
    fn serve_slowly(chunks: Vec<Vec<u8>>, pause: StdDuration) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let chunks = chunks.clone();
                std::thread::spawn(move || {
                    let mut request = [0u8; 1024];
                    let _ = stream.read(&mut request);
                    let length: usize = chunks.iter().map(Vec::len).sum();
                    let head = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n"
                    );
                    if stream.write_all(head.as_bytes()).is_err() {
                        return;
                    }
                    for chunk in chunks {
                        sleep(pause);
                        if stream
                            .write_all(&chunk)
                            .and_then(|()| stream.flush())
                            .is_err()
                        {
                            return;
                        }
                    }
                });
            }
        });
        format!("http://{address}/episode.mp3")
    }

    fn environment() -> EnvironmentService {
        let mut environment = EnvironmentService::new();
        environment.proxy_url = None;
        environment
    }

    fn chunks() -> Vec<Vec<u8>> {
        (0..4u8).map(|i| vec![i; 64 * 1024]).collect()
    }

    #[test]
    fn a_total_request_timeout_cuts_a_slow_download_off_mid_body() {
        // What #2438 reported: the response starts, but the body takes longer
        // than the request timeout and reqwest gives up while reading it.
        let url = serve_slowly(chunks(), StdDuration::from_millis(300));
        let client =
            binary_sync_client_with_timeout(&environment(), Some(StdDuration::from_millis(500)))
                .unwrap();

        let error = client
            .get(&url)
            .send()
            .and_then(reqwest::blocking::Response::bytes)
            .unwrap_err();

        assert!(
            error.is_timeout() || error.is_decode() || error.is_body(),
            "{error}"
        );
    }

    #[test]
    fn episode_downloads_take_as_long_as_the_body_needs() {
        let url = serve_slowly(chunks(), StdDuration::from_millis(300));

        let bytes = fetch_bytes_with_retries(&environment(), &url).unwrap();

        assert_eq!(bytes, chunks().concat());
    }

    #[test]
    fn episode_can_be_streamed_directly_to_a_file() {
        let url = serve_slowly(chunks(), StdDuration::from_millis(1));
        let path =
            std::env::temp_dir().join(format!("podfetch-stream-test-{}", uuid::Uuid::new_v4()));

        let suffix = fetch_to_path(
            &environment(),
            DetermineFileExtensionReturn::String("mp3".to_string()),
            &url,
            &path,
        )
        .unwrap();

        assert_eq!(suffix, "mp3");
        assert_eq!(std::fs::read(&path).unwrap(), chunks().concat());
        std::fs::remove_file(path).unwrap();
    }
}
