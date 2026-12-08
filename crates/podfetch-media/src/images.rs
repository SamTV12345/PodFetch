//! Fetching episode audio and images over HTTP, and PodFetch's default
//! image for episodes and podcasts without one.

use common_infrastructure::config::EnvironmentService;
use common_infrastructure::error::{
    CustomError, CustomErrorInner, ErrorSeverity, map_reqwest_error,
};
use common_infrastructure::http::{get_async_sync_client, get_sync_client};
use podfetch_storage::DetermineFileExtensionReturn;
use reqwest::header::ACCEPT_ENCODING;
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
}
