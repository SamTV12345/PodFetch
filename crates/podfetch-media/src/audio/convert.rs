//! Converting episode audio with ffmpeg: HLS streams into one file, any
//! format into Opus.

use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use common_infrastructure::http::COMMON_USER_AGENT;

/// True when the downloaded body is an HLS playlist (`#EXTM3U`) instead of
/// audio — some hosts (e.g. podtoo.com, issue #1402) serve HLS behind a
/// `.mp3` enclosure URL, so the suffix check never sees it.
pub fn is_hls_playlist(bytes: &[u8]) -> bool {
    let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes);
    let start = bytes
        .iter()
        .position(|b| !b.is_ascii_whitespace())
        .unwrap_or(0);
    bytes[start..].starts_with(b"#EXTM3U")
}

/// The ffmpeg muxer for a remuxed HLS episode of `suffix`. The staging file
/// has no extension, so ffmpeg can't pick the container from the name.
fn hls_muxer(suffix: &str) -> &'static str {
    match suffix {
        "mp3" => "mp3",
        // .m4a: ffmpeg's "ipod" muxer, as it picks for that extension.
        _ => "ipod",
    }
}

/// Lets ffmpeg fetch the HLS segments and remux them into `destination`,
/// keeping the episode out of the process memory. Raw MP3 segments stay MP3,
/// everything else (usually ADTS AAC) goes into M4A; returns the suffix.
pub fn download_hls_episode_to_path(
    url: &str,
    destination: &std::path::Path,
) -> Result<String, CustomError> {
    let codec = std::process::Command::new("ffprobe")
        .args([
            "-user_agent",
            COMMON_USER_AGENT,
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=codec_name",
            "-of",
            "csv=p=0",
            url,
        ])
        .output()
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| {
            String::from_utf8_lossy(&output.stdout)
                .lines()
                .next()
                .map(|line| line.trim().to_string())
        });
    let suffix = match codec.as_deref() {
        Some("mp3") => "mp3",
        _ => "m4a",
    };
    let output = std::process::Command::new("ffmpeg")
        .args([
            "-user_agent",
            COMMON_USER_AGENT,
            "-i",
            url,
            "-c",
            "copy",
            "-vn",
            "-f",
            hls_muxer(suffix),
            "-y",
            &destination.to_string_lossy(),
        ])
        .output()
        .map_err(|error| {
            CustomErrorInner::Conflict(
                format!("Episode is served as HLS; ffmpeg is required to download it: {error}"),
                ErrorSeverity::Error,
            )
        })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(CustomErrorInner::Conflict(
            format!("ffmpeg HLS download failed for {url}: {stderr}"),
            ErrorSeverity::Error,
        )
        .into());
    }
    Ok(suffix.to_string())
}

/// Re-encodes the file at `input_path` to Opus next to it and removes the
/// original. Returns the path of the Opus file. `filter` changes the audio on
/// the way, e.g. its loudness.
pub fn transcode_to_opus(input_path: &str, filter: Option<&str>) -> Result<String, CustomError> {
    let opus_path = {
        let p = std::path::Path::new(input_path);
        p.with_extension("opus").to_string_lossy().to_string()
    };

    let output = std::process::Command::new("ffmpeg")
        .args(["-i", input_path])
        .args(filter.map(|filter| ["-af", filter]).iter().flatten())
        .args(["-c:a", "libopus", "-b:a", "48k", "-vn", "-y", &opus_path])
        .output()
        .map_err(|e| {
            CustomErrorInner::Conflict(format!("Failed to run ffmpeg: {e}"), ErrorSeverity::Warning)
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(CustomErrorInner::Conflict(
            format!("ffmpeg transcode failed: {stderr}"),
            ErrorSeverity::Warning,
        )
        .into());
    }

    // Remove the original file after successful transcoding
    if let Err(e) = std::fs::remove_file(input_path) {
        tracing::warn!("Could not remove original file after opus transcode: {e}");
    }

    tracing::info!("Transcoded to opus: {opus_path}");
    Ok(opus_path)
}

#[cfg(test)]
mod tests {
    use super::{download_hls_episode_to_path, is_hls_playlist};

    #[test]
    fn is_hls_playlist_detects_m3u8_bodies_only() {
        // plain playlist, with UTF-8 BOM, and with leading whitespace
        assert!(is_hls_playlist(b"#EXTM3U\n#EXT-X-VERSION:3\n"));
        assert!(is_hls_playlist(b"\xEF\xBB\xBF#EXTM3U\n"));
        assert!(is_hls_playlist(b"\n  #EXTM3U\n"));
        // real audio bodies must not match
        assert!(!is_hls_playlist(b"ID3\x04\x00\x00\x00\x00\x00\x00"));
        assert!(!is_hls_playlist(b"\xFF\xFB\x90\x00"));
        assert!(!is_hls_playlist(b""));
    }

    /// Serves `body` over HTTP on a local port, like a podcast host would.
    /// ffmpeg only accepts the `-user_agent` option the download passes for
    /// HTTP inputs; for a plain file it stops with "Option user_agent not
    /// found".
    fn serve(body: Vec<u8>) -> String {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let body = body.clone();
                std::thread::spawn(move || {
                    let mut request = [0u8; 2048];
                    let _ = stream.read(&mut request);
                    let head = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: audio/mp4\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                        body.len()
                    );
                    let _ = stream
                        .write_all(head.as_bytes())
                        .and_then(|()| stream.write_all(&body));
                });
            }
        });
        format!("http://{address}/segment.m4a")
    }

    /// Remuxes the file at `source` (served over HTTP) into an
    /// extension-less staging file, as the download does. Needs ffmpeg; skips
    /// without it.
    fn remux_into_staging(source: &std::path::Path) -> Option<(String, std::path::PathBuf)> {
        if std::process::Command::new("ffmpeg")
            .arg("-version")
            .output()
            .is_err()
        {
            eprintln!("ffmpeg not installed, skipping");
            return None;
        }
        let staging =
            std::env::temp_dir().join(format!("podfetch-download-{}", uuid::Uuid::new_v4()));
        let url = serve(std::fs::read(source).unwrap());
        let suffix = download_hls_episode_to_path(&url, &staging).unwrap();
        Some((suffix, staging))
    }

    #[test]
    fn an_hls_episode_is_remuxed_into_a_staging_file_without_an_extension() {
        let dir = std::env::temp_dir().join(format!("podfetch-hls-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("segment.m4a");
        std::fs::copy(
            concat!(env!("CARGO_MANIFEST_DIR"), "/test-data/faststart.m4a"),
            &source,
        )
        .unwrap();

        if let Some((suffix, staging)) = remux_into_staging(&source) {
            assert_eq!(suffix, "m4a");
            let written = std::fs::read(&staging).unwrap();
            assert_eq!(
                &written[4..8],
                b"ftyp",
                "an MP4 container, not ffmpeg's error"
            );
            let _ = std::fs::remove_file(staging);
        }
        let _ = std::fs::remove_dir_all(dir);
    }
}
