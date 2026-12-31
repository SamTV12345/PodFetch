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
    user_agent: &str,
) -> Result<reqwest::blocking::Client, CustomError> {
    binary_sync_client_with_timeout(environment, user_agent, None)
}

fn binary_sync_client_with_timeout(
    environment: &EnvironmentService,
    user_agent: &str,
    total_timeout: Option<StdDuration>,
) -> Result<reqwest::blocking::Client, CustomError> {
    get_sync_client(environment)
        .user_agent(user_agent)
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

fn binary_async_client(
    environment: &EnvironmentService,
    user_agent: &str,
) -> Result<reqwest::Client, CustomError> {
    get_async_sync_client(environment)
        .user_agent(user_agent)
        .no_gzip()
        .no_brotli()
        .no_deflate()
        .no_zstd()
        .build()
        .map_err(map_reqwest_error)
}

fn fetch_bytes_with_retries(
    environment: &EnvironmentService,
    user_agent: &str,
    url: &str,
) -> Result<Vec<u8>, CustomError> {
    fetch_bytes_with_retries_using(&binary_sync_client(environment, user_agent)?, url)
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
    user_agent: &str,
    url: &str,
) -> Result<Vec<u8>, CustomError> {
    const MAX_RETRIES: usize = 3;
    for attempt in 1..=MAX_RETRIES {
        let client = binary_async_client(environment, user_agent)?;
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
    user_agent: &str,
    dt: DetermineFileExtensionReturn,
    podcast_episode_url: &str,
) -> Result<(String, Vec<u8>), CustomError> {
    match dt {
        DetermineFileExtensionReturn::FileExtension(suffix, bytes) => Ok((suffix, bytes)),
        DetermineFileExtensionReturn::String(suffix) => {
            let resp = fetch_bytes_with_retries(environment, user_agent, podcast_episode_url)?;
            Ok((suffix, resp))
        }
    }
}

/// How many times an episode download is tried: a connection that drops
/// halfway through a large file is common on slow links.
const STREAM_ATTEMPTS: usize = 3;

/// Why one attempt at [`stream_to_path`] failed, and whether another may help.
enum Attempt {
    /// The connection or the server failed; trying again may work.
    Retry(CustomError),
    /// The server refused (e.g. 404) or the file can't be written.
    Final(CustomError),
}

/// Downloads an audio or image response directly to `path`, never holding
/// the body in memory, and returns its suffix (from the URL, else the
/// response's content type, else `file_type`). A dropped connection or a
/// server error is tried again, up to three times in all; each attempt starts
/// the file over. An error status fails without storing the error page.
pub fn stream_to_path(
    environment: &EnvironmentService,
    user_agent: &str,
    url: &str,
    file_type: FileType,
    path: &Path,
) -> Result<String, CustomError> {
    let client = binary_sync_client(environment, user_agent)?;
    // A failed download leaves no partial file behind, whatever attempt failed.
    let give_up = |error: CustomError| {
        let _ = std::fs::remove_file(path);
        Err(error)
    };
    for attempt in 1..=STREAM_ATTEMPTS {
        match stream_once(&client, url, &file_type, path) {
            Ok(suffix) => return Ok(suffix),
            Err(Attempt::Final(error)) => return give_up(error),
            Err(Attempt::Retry(error)) if attempt == STREAM_ATTEMPTS => return give_up(error),
            Err(Attempt::Retry(error)) => {
                tracing::warn!(
                    "Download attempt {attempt}/{STREAM_ATTEMPTS} failed for {url}: {error}"
                );
                sleep(StdDuration::from_millis(250 * attempt as u64));
            }
        }
    }
    unreachable!("the last attempt returns")
}

fn stream_once(
    client: &reqwest::blocking::Client,
    url: &str,
    file_type: &FileType,
    path: &Path,
) -> Result<String, Attempt> {
    let mut response = client
        .get(url)
        .header(ACCEPT_ENCODING, "identity")
        .send()
        .map_err(|error| Attempt::Retry(map_reqwest_error(error)))?;
    let status = response.status();
    if !status.is_success() {
        let error: CustomError = CustomErrorInner::Conflict(
            format!("Downloading {url} failed: the server answered {status}"),
            ErrorSeverity::Error,
        )
        .into();
        let worth_retrying =
            status.is_server_error() || status == reqwest::StatusCode::TOO_MANY_REQUESTS;
        return Err(if worth_retrying {
            Attempt::Retry(error)
        } else {
            Attempt::Final(error)
        });
    }
    let suffix = suffix_of(url, &response, file_type);
    let mut file = File::create(path).map_err(|error| {
        Attempt::Final(map_io_error(
            error,
            Some(path.to_string_lossy().into_owned()),
            ErrorSeverity::Error,
        ))
    })?;
    response
        .copy_to(&mut file)
        .map_err(|error| Attempt::Retry(map_reqwest_error(error)))?;
    Ok(suffix)
}

/// The file suffix: the URL's extension, else the content type's, else the
/// file type's default.
fn suffix_of(url: &str, response: &reqwest::blocking::Response, file_type: &FileType) -> String {
    url.parse::<url::Url>()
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
        .unwrap_or_else(|| file_type.to_string())
}

/// [`fetch_with_suffix`] for async callers.
pub async fn fetch_with_suffix_async(
    environment: &EnvironmentService,
    user_agent: &str,
    dt: DetermineFileExtensionReturn,
    podcast_episode_url: &str,
) -> Result<(String, Vec<u8>), CustomError> {
    match dt {
        DetermineFileExtensionReturn::FileExtension(suffix, bytes) => Ok((suffix, bytes)),
        DetermineFileExtensionReturn::String(suffix) => {
            let resp = fetch_bytes_with_retries_async(environment, user_agent, podcast_episode_url)
                .await?;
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

    /// Answers one request and hands over its head.
    fn serve_once() -> (String, std::sync::mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/file.jpg", listener.local_addr().unwrap());
        let (sender, head) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0u8; 2048];
            let read = stream.read(&mut request).unwrap();
            let _ = stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 1\r\nConnection: close\r\n\r\nx");
            let _ = sender.send(String::from_utf8_lossy(&request[..read]).to_lowercase());
        });
        (url, head)
    }

    #[test]
    fn episodes_and_images_are_asked_for_with_the_given_user_agent() {
        let unknown = || DetermineFileExtensionReturn::String("jpg".to_string());
        let path = std::env::temp_dir().join(format!("podfetch-agent-{}", std::process::id()));

        let (url, head) = serve_once();
        stream_to_path(&environment(), "Test/1", &url, FileType::Audio, &path).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert!(head.recv().unwrap().contains("user-agent: test/1\r\n"));

        let (url, head) = serve_once();
        fetch_with_suffix(&environment(), "Test/1", unknown(), &url).unwrap();
        assert!(head.recv().unwrap().contains("user-agent: test/1\r\n"));

        let (url, head) = serve_once();
        tokio::runtime::Runtime::new()
            .unwrap()
            .block_on(fetch_with_suffix_async(
                &environment(),
                "Test/1",
                unknown(),
                &url,
            ))
            .unwrap();
        assert!(head.recv().unwrap().contains("user-agent: test/1\r\n"));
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
        let client = binary_sync_client_with_timeout(
            &environment(),
            "Test/1",
            Some(StdDuration::from_millis(500)),
        )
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

        let bytes = fetch_bytes_with_retries(&environment(), "Test/1", &url).unwrap();

        assert_eq!(bytes, chunks().concat());
    }

    /// Answers each request with the next of `responses` (raw HTTP, so a
    /// response can cut off mid-body); the last one repeats. Returns the URL
    /// and the number of requests served.
    fn serve_in_turn(
        responses: Vec<Vec<u8>>,
    ) -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let served = std::sync::Arc::new(AtomicUsize::new(0));
        let counter = served.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let index = counter.fetch_add(1, Ordering::SeqCst);
                let response = responses[index.min(responses.len() - 1)].clone();
                let mut request = [0u8; 1024];
                let _ = stream.read(&mut request);
                let _ = stream.write_all(&response);
                let _ = stream.flush();
            }
        });
        (format!("http://{address}/episode.mp3"), served)
    }

    fn ok_response(body: &[u8]) -> Vec<u8> {
        let mut response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        )
        .into_bytes();
        response.extend_from_slice(body);
        response
    }

    fn staged_path() -> std::path::PathBuf {
        std::env::temp_dir().join(format!("podfetch-stream-test-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn episode_can_be_streamed_directly_to_a_file() {
        let url = serve_slowly(chunks(), StdDuration::from_millis(1));
        let path = staged_path();

        let suffix =
            stream_to_path(&environment(), "Test/1", &url, FileType::Audio, &path).unwrap();

        assert_eq!(suffix, "mp3");
        assert_eq!(std::fs::read(&path).unwrap(), chunks().concat());
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn a_connection_dropped_mid_episode_is_tried_again_from_the_start() {
        let body = chunks().concat();
        // Promises the whole body, sends half, hangs up.
        let mut cut = ok_response(&body);
        cut.truncate(cut.len() - body.len() / 2);
        let (url, served) = serve_in_turn(vec![cut, ok_response(&body)]);
        let path = staged_path();

        stream_to_path(&environment(), "Test/1", &url, FileType::Audio, &path).unwrap();

        assert_eq!(served.load(std::sync::atomic::Ordering::SeqCst), 2);
        assert_eq!(
            std::fs::read(&path).unwrap(),
            body,
            "the second attempt replaced the half file"
        );
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn an_episode_that_keeps_failing_is_tried_three_times() {
        let error = b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 4\r\nConnection: close\r\n\r\nbusy".to_vec();
        let (url, served) = serve_in_turn(vec![error]);
        let path = staged_path();

        assert!(stream_to_path(&environment(), "Test/1", &url, FileType::Audio, &path).is_err());
        assert_eq!(served.load(std::sync::atomic::Ordering::SeqCst), 3);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn an_error_page_is_not_stored_as_the_episode_nor_tried_again() {
        let not_found = b"HTTP/1.1 404 Not Found\r\nContent-Type: text/html\r\nContent-Length: 9\r\nConnection: close\r\n\r\nnot found".to_vec();
        let (url, served) = serve_in_turn(vec![not_found]);
        let path = staged_path();

        let error =
            stream_to_path(&environment(), "Test/1", &url, FileType::Audio, &path).unwrap_err();

        assert!(error.to_string().contains("404"), "{error}");
        assert_eq!(served.load(std::sync::atomic::Ordering::SeqCst), 1);
        assert!(!path.exists(), "no file for an error page");
    }

    #[test]
    fn half_an_episode_is_not_left_behind_when_a_later_attempt_fails() {
        let body = chunks().concat();
        let mut cut = ok_response(&body);
        cut.truncate(cut.len() - body.len() / 2);
        let not_found =
            b"HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nnot found"
                .to_vec();
        let (url, served) = serve_in_turn(vec![cut, not_found]);
        let path = staged_path();

        assert!(stream_to_path(&environment(), "Test/1", &url, FileType::Audio, &path).is_err());

        assert_eq!(served.load(std::sync::atomic::Ordering::SeqCst), 2);
        assert!(
            !path.exists(),
            "the half file from the first attempt is gone"
        );
    }
}
