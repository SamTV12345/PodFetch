//! Runs yt-dlp, which fetches what YouTube serves only to its own player:
//! the audio of a video, and the channel behind a `/@handle` page.

use crate::config::EnvironmentService;
use crate::error::ErrorSeverity::Warning;
use crate::error::{CustomError, CustomErrorInner};
use std::path::{Path, PathBuf};
use std::process::Command;

/// The audio formats asked for, best first: m4a plays everywhere.
pub const AUDIO_FORMAT: &str = "bestaudio[ext=m4a]/bestaudio/best";

/// How to run yt-dlp.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct YtDlp {
    pub program: String,
    /// A cookies.txt for YouTube, for servers YouTube asks to sign in.
    pub cookies: Option<String>,
}

impl From<&EnvironmentService> for YtDlp {
    fn from(environment: &EnvironmentService) -> Self {
        Self {
            program: environment.yt_dlp_path.clone(),
            cookies: environment.yt_dlp_cookies.clone(),
        }
    }
}

impl YtDlp {
    /// What every call passes: the JS runtime the image ships (QuickJS; yt-dlp
    /// needs one for YouTube, and still uses Deno where installed), and the
    /// cookies if any.
    fn common_args(&self) -> Vec<String> {
        let mut args = vec!["--js-runtimes".to_string(), "quickjs".to_string()];
        if let Some(cookies) = &self.cookies {
            args.extend(["--cookies".to_string(), cookies.clone()]);
        }
        args
    }

    /// Runs yt-dlp with `args`; its first line of output.
    pub fn run(&self, args: &[String]) -> Result<String, CustomError> {
        let mut all = self.common_args();
        all.extend_from_slice(args);
        run(&self.program, &all)
    }

    /// The direct URL of a video's audio stream.
    pub fn stream_url(&self, video_url: &str) -> Result<String, CustomError> {
        self.run(&stream_url_args(video_url))
    }

    /// The length of a video in seconds, without downloading it; `None` when
    /// YouTube gives none (a live stream, a premiere that has not begun).
    pub fn duration_seconds(&self, video_url: &str) -> Result<Option<u32>, CustomError> {
        self.run(&duration_args(video_url))
            .map(|printed| parse_duration(&printed))
    }

    /// Downloads a video's audio into `directory`; the file it wrote.
    pub fn download_audio(
        &self,
        video_url: &str,
        directory: &Path,
    ) -> Result<PathBuf, CustomError> {
        self.run(&download_args(video_url, directory))
            .map(PathBuf::from)
    }

    /// The channel of a channel page.
    pub fn channel_id(&self, page_url: &str) -> Result<String, CustomError> {
        self.run(&channel_id_args(page_url))
    }
}

/// The arguments that print the direct URL of a video's audio stream.
pub fn stream_url_args(video_url: &str) -> Vec<String> {
    [
        "--no-playlist",
        "--no-warnings",
        "--format",
        AUDIO_FORMAT,
        "--get-url",
        video_url,
    ]
    .map(String::from)
    .to_vec()
}

/// The arguments that print a video's length in seconds and download nothing.
pub fn duration_args(video_url: &str) -> Vec<String> {
    [
        "--no-playlist",
        "--no-warnings",
        "--skip-download",
        "--print",
        "duration",
        video_url,
    ]
    .map(String::from)
    .to_vec()
}

/// The seconds yt-dlp printed for `duration`: whole or fractional, or `NA`
/// when the video has no length yet.
pub fn parse_duration(printed: &str) -> Option<u32> {
    let seconds = printed.trim().parse::<f64>().ok()?;
    if seconds.is_finite() && (0.0..=f64::from(u32::MAX)).contains(&seconds) {
        // Checked above: within u32, and rounded to whole seconds.
        Some(seconds.round() as u32)
    } else {
        None
    }
}

/// The arguments that download a video's audio to `directory/<id>.<ext>`.
pub fn download_args(video_url: &str, directory: &Path) -> Vec<String> {
    vec![
        "--no-playlist".into(),
        "--no-warnings".into(),
        "--no-progress".into(),
        "--format".into(),
        AUDIO_FORMAT.into(),
        "--output".into(),
        directory
            .join("%(id)s.%(ext)s")
            .to_string_lossy()
            .into_owned(),
        "--print".into(),
        "after_move:filepath".into(),
        video_url.into(),
    ]
}

/// The arguments that print the channel id of a channel page or playlist.
pub fn channel_id_args(page_url: &str) -> Vec<String> {
    [
        "--flat-playlist",
        "--playlist-items",
        "1",
        "--no-warnings",
        "--print",
        "playlist_channel_id",
        page_url,
    ]
    .map(String::from)
    .to_vec()
}

/// Runs yt-dlp; its first line of output on success.
pub fn run(program: &str, args: &[String]) -> Result<String, CustomError> {
    let output = Command::new(program).args(args).output().map_err(|error| {
        tracing::error!("yt-dlp ({program}) could not be started: {error}");
        CustomError::from(CustomErrorInner::BadRequest(
            format!("YouTube needs yt-dlp, which could not be started ({error}). Install it or set YT_DLP_PATH."),
            Warning,
        ))
    })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        tracing::error!("yt-dlp failed: {}", stderr.trim());
        return Err(CustomErrorInner::BadRequest(
            format!(
                "yt-dlp failed: {}",
                stderr.lines().last().unwrap_or("").trim()
            ),
            Warning,
        )
        .into());
    }
    String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(str::to_string)
        .ok_or_else(|| {
            CustomErrorInner::BadRequest("yt-dlp printed nothing".to_string(), Warning).into()
        })
}

/// Downloads a video's audio into `directory`; the file it wrote.
pub fn download_audio(
    program: &str,
    video_url: &str,
    directory: &Path,
) -> Result<PathBuf, CustomError> {
    run(program, &download_args(video_url, directory)).map(PathBuf::from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_for_audio_only_and_one_video() {
        let args = download_args("https://www.youtube.com/watch?v=x", Path::new("/tmp/dl"));
        assert!(
            args.windows(2)
                .any(|pair| pair == ["--format", AUDIO_FORMAT])
        );
        assert!(args.contains(&"--no-playlist".to_string()));
        assert!(args.contains(&"/tmp/dl/%(id)s.%(ext)s".to_string()));
        assert_eq!(
            args.last().map(String::as_str),
            Some("https://www.youtube.com/watch?v=x")
        );
        assert_eq!(stream_url_args("u").last().map(String::as_str), Some("u"));
    }

    #[test]
    fn asks_for_the_length_of_one_video_and_downloads_nothing() {
        let args = duration_args("https://www.youtube.com/watch?v=x");
        assert!(args.contains(&"--skip-download".to_string()));
        assert!(args.contains(&"--no-playlist".to_string()));
        assert!(args.windows(2).any(|pair| pair == ["--print", "duration"]));
        assert_eq!(
            args.last().map(String::as_str),
            Some("https://www.youtube.com/watch?v=x")
        );
    }

    #[test]
    fn reads_the_printed_length() {
        assert_eq!(parse_duration("212\n"), Some(212));
        assert_eq!(parse_duration("59.6"), Some(60));
        assert_eq!(parse_duration("0"), Some(0));
        // A live stream or a premiere has none yet; nothing else is a length.
        assert_eq!(parse_duration("NA"), None);
        assert_eq!(parse_duration(""), None);
        assert_eq!(parse_duration("-5"), None);
    }

    #[test]
    fn passes_the_js_runtime_and_cookies_first() {
        let without = YtDlp {
            program: "yt-dlp".into(),
            cookies: None,
        };
        assert_eq!(without.common_args(), vec!["--js-runtimes", "quickjs"]);
        let with = YtDlp {
            program: "yt-dlp".into(),
            cookies: Some("/data/cookies.txt".into()),
        };
        assert_eq!(
            with.common_args(),
            vec!["--js-runtimes", "quickjs", "--cookies", "/data/cookies.txt"]
        );
    }

    #[test]
    fn reports_a_missing_program_as_a_request_problem() {
        let error = run("/nonexistent/yt-dlp", &stream_url_args("u")).unwrap_err();
        assert!(
            matches!(error.inner, CustomErrorInner::BadRequest(ref message, _) if message.contains("YT_DLP_PATH"))
        );
    }

    #[test]
    fn returns_the_first_line_a_program_prints() {
        // `echo` stands in for yt-dlp: it prints its arguments.
        assert_eq!(
            run("echo", &["  ".into(), "https://stream".into()]).unwrap(),
            "https://stream"
        );
    }
}
