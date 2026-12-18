//! Runs yt-dlp, which fetches what YouTube serves only to its own player:
//! the audio of a video, and the channel behind a `/@handle` page.

use crate::config::EnvironmentService;
use crate::error::ErrorSeverity::Warning;
use crate::error::{CustomError, CustomErrorInner};
use std::path::{Path, PathBuf};
use std::process::Command;

/// The audio formats asked for, best first: m4a plays everywhere.
pub const AUDIO_FORMAT: &str = "bestaudio[ext=m4a]/bestaudio/best";

/// What of a YouTube video is downloaded: the sound only, or the picture too
/// up to a height.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum DownloadQuality {
    #[default]
    Audio,
    Video720,
    Video1080,
    Video2160,
}

impl DownloadQuality {
    /// The value stored in the settings and sent to the clients.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Audio => "audio",
            Self::Video720 => "video-720",
            Self::Video1080 => "video-1080",
            Self::Video2160 => "video-2160",
        }
    }

    /// The quality a stored value stands for; anything unknown is audio,
    /// the cheapest download, so a bad value never fills the disk.
    pub fn parse(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "video-720" => Self::Video720,
            "video-1080" => Self::Video1080,
            "video-2160" => Self::Video2160,
            _ => Self::Audio,
        }
    }

    /// The tallest picture that is downloaded; `None` for audio only.
    pub fn max_height(self) -> Option<u32> {
        match self {
            Self::Audio => None,
            Self::Video720 => Some(720),
            Self::Video1080 => Some(1080),
            Self::Video2160 => Some(2160),
        }
    }

    pub fn is_video(self) -> bool {
        self.max_height().is_some()
    }

    /// yt-dlp's `--format`, `--format-sort` and `--merge-output-format` for
    /// this quality. Up to 1080p it asks for H.264 and AAC in an MP4, which
    /// every browser and phone plays. YouTube has no H.264 above 1080p, so
    /// 4K is VP9 with Opus in WebM, which Chrome, Firefox and Android play
    /// but Safari and iOS may not.
    fn selection(self) -> Option<[String; 6]> {
        let height = self.max_height()?;
        let (sort, container) = if height > 1080 {
            ("res,vcodec:vp9,acodec:opus", "webm")
        } else {
            ("res,vcodec:h264,acodec:aac", "mp4")
        };
        Some([
            "--format".into(),
            format!("bv*[height<={height}]+ba/b[height<={height}]"),
            "--format-sort".into(),
            sort.into(),
            "--merge-output-format".into(),
            container.into(),
        ])
    }
}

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

    /// Downloads a video into `directory` as `quality` says; the file it wrote.
    pub fn download(
        &self,
        video_url: &str,
        directory: &Path,
        quality: DownloadQuality,
    ) -> Result<PathBuf, CustomError> {
        self.run(&download_args(video_url, directory, quality))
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

/// The arguments that download a video to `directory/<id>.<ext>`: its audio,
/// or the picture too.
pub fn download_args(video_url: &str, directory: &Path, quality: DownloadQuality) -> Vec<String> {
    let mut args = vec![
        "--no-playlist".into(),
        "--no-warnings".into(),
        "--no-progress".into(),
    ];
    match quality.selection() {
        Some(selection) => args.extend(selection),
        None => args.extend(["--format".into(), AUDIO_FORMAT.into()]),
    }
    args.extend([
        "--output".into(),
        directory
            .join("%(id)s.%(ext)s")
            .to_string_lossy()
            .into_owned(),
        "--print".into(),
        "after_move:filepath".into(),
        video_url.into(),
    ]);
    args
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

/// Downloads a video into `directory` as `quality` says; the file it wrote.
pub fn download(
    program: &str,
    video_url: &str,
    directory: &Path,
    quality: DownloadQuality,
) -> Result<PathBuf, CustomError> {
    run(program, &download_args(video_url, directory, quality)).map(PathBuf::from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_for_audio_only_and_one_video() {
        let args = download_args(
            "https://www.youtube.com/watch?v=x",
            Path::new("/tmp/dl"),
            DownloadQuality::Audio,
        );
        assert!(
            args.windows(2)
                .any(|pair| pair == ["--format", AUDIO_FORMAT])
        );
        assert!(!args.contains(&"--merge-output-format".to_string()));
        assert!(args.contains(&"--no-playlist".to_string()));
        assert!(args.contains(&"/tmp/dl/%(id)s.%(ext)s".to_string()));
        assert_eq!(
            args.last().map(String::as_str),
            Some("https://www.youtube.com/watch?v=x")
        );
        assert_eq!(stream_url_args("u").last().map(String::as_str), Some("u"));
    }

    fn args_for(quality: DownloadQuality) -> Vec<String> {
        download_args(
            "https://www.youtube.com/watch?v=x",
            Path::new("/tmp/dl"),
            quality,
        )
    }

    fn value_of<'a>(args: &'a [String], flag: &str) -> Option<&'a str> {
        args.windows(2)
            .find(|pair| pair[0] == flag)
            .map(|pair| pair[1].as_str())
    }

    #[test]
    fn up_to_1080p_asks_for_h264_and_aac_in_an_mp4() {
        let args = args_for(DownloadQuality::Video1080);
        assert_eq!(
            value_of(&args, "--format"),
            Some("bv*[height<=1080]+ba/b[height<=1080]")
        );
        assert_eq!(
            value_of(&args, "--format-sort"),
            Some("res,vcodec:h264,acodec:aac")
        );
        assert_eq!(value_of(&args, "--merge-output-format"), Some("mp4"));
        assert_ne!(value_of(&args, "--format"), Some(AUDIO_FORMAT));
    }

    #[test]
    fn the_height_limit_follows_the_quality() {
        let format = |quality| {
            value_of(&args_for(quality), "--format")
                .unwrap()
                .to_string()
        };
        assert_eq!(
            format(DownloadQuality::Video720),
            "bv*[height<=720]+ba/b[height<=720]"
        );
        assert_eq!(
            format(DownloadQuality::Video2160),
            "bv*[height<=2160]+ba/b[height<=2160]"
        );
    }

    #[test]
    fn four_k_is_vp9_and_opus_in_a_webm_because_youtube_has_no_h264_there() {
        let args = args_for(DownloadQuality::Video2160);
        assert_eq!(
            value_of(&args, "--format-sort"),
            Some("res,vcodec:vp9,acodec:opus")
        );
        assert_eq!(value_of(&args, "--merge-output-format"), Some("webm"));
    }

    #[test]
    fn a_video_download_still_takes_one_video_and_reports_the_final_path() {
        let args = args_for(DownloadQuality::Video720);
        assert!(args.contains(&"--no-playlist".to_string()));
        assert_eq!(value_of(&args, "--print"), Some("after_move:filepath"));
        assert_eq!(
            args.last().map(String::as_str),
            Some("https://www.youtube.com/watch?v=x")
        );
    }

    #[test]
    fn qualities_round_trip_and_an_unknown_value_means_audio() {
        for quality in [
            DownloadQuality::Audio,
            DownloadQuality::Video720,
            DownloadQuality::Video1080,
            DownloadQuality::Video2160,
        ] {
            assert_eq!(DownloadQuality::parse(quality.as_str()), quality);
        }
        assert_eq!(DownloadQuality::parse(""), DownloadQuality::Audio);
        assert_eq!(DownloadQuality::parse("video-8k"), DownloadQuality::Audio);
        assert_eq!(
            DownloadQuality::parse(" Video-1080 "),
            DownloadQuality::Video1080
        );
        assert!(!DownloadQuality::Audio.is_video());
        assert!(DownloadQuality::Video720.is_video());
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
