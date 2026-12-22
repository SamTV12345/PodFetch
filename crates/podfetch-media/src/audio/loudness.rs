//! Bringing episodes to one loudness, so a quiet podcast does not need the
//! volume turned up and the next one down again.

use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use std::path::Path;
use std::process::Command;

/// What Apple and Spotify recommend for podcasts.
const TARGET_LUFS: f64 = -16.0;
/// A smaller difference is not worth encoding the episode again.
const TOLERANCE_LU: f64 = 1.0;
/// Below this, ffmpeg found (almost) only silence: nothing to go by.
const SILENCE_LUFS: f64 = -60.0;
/// The limiter keeps raised audio under -1 dBFS.
const PEAK_LIMIT: f64 = 0.891;

fn failed(message: impl Into<String>) -> CustomError {
    CustomErrorInner::Conflict(message.into(), ErrorSeverity::Warning).into()
}

fn run(program: &str, args: &[&str]) -> Result<std::process::Output, CustomError> {
    let output = Command::new(program)
        .args(args)
        .output()
        .map_err(|error| failed(format!("Failed to run {program}: {error}")))?;
    if output.status.success() {
        Ok(output)
    } else {
        Err(failed(format!(
            "{program} failed: {}",
            String::from_utf8_lossy(&output.stderr)
        )))
    }
}

/// The integrated loudness from the summary ffmpeg's `ebur128` filter
/// prints last, e.g. `    I:         -23.1 LUFS`.
fn integrated_loudness(report: &str) -> Option<f64> {
    report
        .lines()
        .rev()
        .find_map(|line| line.trim().strip_prefix("I:")?.trim().strip_suffix("LUFS"))
        .and_then(|value| value.trim().parse().ok())
}

/// The ffmpeg audio filter that brings audio of this loudness to the
/// target; `None` when it is close enough, or silent.
fn filter_for(loudness: f64) -> Option<String> {
    let gain = TARGET_LUFS - loudness;
    if loudness < SILENCE_LUFS || gain.abs() < TOLERANCE_LU {
        return None;
    }
    // One gain for the whole episode keeps quiet and loud passages apart.
    // Only raising can push peaks too high; the limiter catches those.
    Some(if gain > 0.0 {
        format!("volume={gain:.2}dB,alimiter=limit={PEAK_LIMIT}:level=false")
    } else {
        format!("volume={gain:.2}dB")
    })
}

/// Measures the file; returns the ffmpeg filter that normalises it, `None`
/// when it is fine as it is. Decodes the whole file, but in chunks.
pub fn normalizing_filter(path: &Path) -> Result<Option<String>, CustomError> {
    let output = run(
        "ffmpeg",
        &[
            "-hide_banner",
            "-nostats",
            "-i",
            &path.to_string_lossy(),
            "-map",
            "0:a:0",
            "-af",
            "ebur128=framelog=quiet",
            "-f",
            "null",
            "-",
        ],
    )?;
    let report = String::from_utf8_lossy(&output.stderr);
    let loudness = integrated_loudness(&report)
        .ok_or_else(|| failed("ffmpeg did not report the loudness of the episode"))?;
    Ok(filter_for(loudness))
}

/// The encoder and container that keep an episode in its format. The
/// container follows the file's suffix, because the staging file has none.
fn format_of(codec: &str, suffix: &str) -> Option<(&'static str, &'static str)> {
    match (codec, suffix) {
        ("mp3", "mp3") => Some(("libmp3lame", "mp3")),
        ("aac", "m4a" | "m4b" | "mp4") => Some(("aac", "ipod")),
        ("aac", "aac") => Some(("aac", "adts")),
        ("opus", "opus" | "ogg") => Some(("libopus", "ogg")),
        ("vorbis", "ogg") => Some(("libvorbis", "ogg")),
        _ => None,
    }
}

/// The codec of the first audio stream, and the bit rate in kbit/s of that
/// stream, or of the file when the stream doesn't name one (Ogg).
fn probe(path: &Path) -> Result<(String, u32), CustomError> {
    let output = run(
        "ffprobe",
        &[
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=codec_name,bit_rate:format=bit_rate",
            "-of",
            "default=noprint_wrappers=1",
            &path.to_string_lossy(),
        ],
    )?;
    let report = String::from_utf8_lossy(&output.stdout);
    let values = |key: &'static str| {
        report
            .lines()
            .filter_map(move |line| line.split_once('=').filter(|(name, _)| *name == key))
            .map(|(_, value)| value.trim())
    };
    let codec = values("codec_name").next().unwrap_or_default().to_string();
    let bits = values("bit_rate").find_map(|value| value.parse::<u32>().ok());
    Ok((codec, bits.map_or(128, |bits| bits / 1000).clamp(48, 320)))
}

/// Encodes `input` again with `filter` into `output`, in the same format
/// and bit rate, with its tags, cover and chapters. Returns whether it did:
/// a format it can't keep is left alone.
pub fn apply_filter(
    input: &Path,
    output: &Path,
    suffix: &str,
    filter: &str,
) -> Result<bool, CustomError> {
    let (codec, kbits) = probe(input)?;
    let Some((encoder, muxer)) = format_of(&codec, suffix) else {
        tracing::info!("Not normalising a .{suffix} file with {codec} audio");
        return Ok(false);
    };
    let bit_rate = format!("{kbits}k");
    let (input, output) = (input.to_string_lossy(), output.to_string_lossy());
    let mut args = vec![
        "-hide_banner",
        "-nostats",
        "-i",
        &input,
        "-map",
        "0:a:0",
        "-map_metadata",
        "0",
        "-map_chapters",
        "0",
        "-c:a",
        encoder,
        "-b:a",
        &bit_rate,
        "-af",
        filter,
    ];
    // The cover is a picture stream in MP3 and M4A.
    if matches!(muxer, "mp3" | "ipod") {
        args.extend(["-map", "0:v?", "-c:v", "copy"]);
        args.extend(["-disposition:v", "attached_pic"]);
    }
    args.extend(["-f", muxer, "-y", &output]);
    run("ffmpeg", &args)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_loudness_from_the_summary_not_from_an_earlier_line() {
        let report = "[Parsed_ebur128_0 @ 0x1] Summary:\n\n  Integrated loudness:\n    I:         -23.1 LUFS\n    Threshold: -33.5 LUFS\n\n  Loudness range:\n    LRA:         4.0 LU\n";
        assert_eq!(integrated_loudness(report), Some(-23.1));
        assert_eq!(integrated_loudness("no audio"), None);
    }

    #[test]
    fn raises_quiet_audio_under_a_limiter_and_lowers_loud_audio() {
        assert_eq!(
            filter_for(-26.0).as_deref(),
            Some("volume=10.00dB,alimiter=limit=0.891:level=false")
        );
        assert_eq!(filter_for(-9.5).as_deref(), Some("volume=-6.50dB"));
    }

    #[test]
    fn leaves_audio_near_the_target_and_silence_alone() {
        assert_eq!(filter_for(-16.5), None);
        assert_eq!(filter_for(-70.0), None);
    }

    /// A tone of ten seconds in the format of `suffix`, with a title and two
    /// chapters; `None` when ffmpeg is not installed.
    fn tone(dir: &Path, suffix: &str, volume: &str) -> Option<std::path::PathBuf> {
        std::fs::create_dir_all(dir).unwrap();
        let meta = dir.join("meta.txt");
        std::fs::write(
            &meta,
            ";FFMETADATA1\ntitle=Folge\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=4000\ntitle=Eins\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=4000\nEND=10000\ntitle=Zwei\n",
        )
        .unwrap();
        let path = dir.join(format!("tone.{suffix}"));
        let made = Command::new("ffmpeg")
            .args(["-f", "lavfi", "-i"])
            .arg("sine=frequency=440:duration=10")
            .arg("-i")
            .arg(&meta)
            .args(["-map", "0:a", "-map_metadata", "1", "-af"])
            .arg(format!("volume={volume}"))
            .args(["-b:a", "96k", "-y"])
            .arg(&path)
            .output();
        match made {
            Ok(output) if output.status.success() => Some(path),
            Ok(output) => panic!("{}", String::from_utf8_lossy(&output.stderr)),
            Err(_) => {
                eprintln!("ffmpeg not installed, skipping");
                None
            }
        }
    }

    fn chapters_and_title(path: &Path) -> String {
        let output = Command::new("ffprobe")
            .args(["-v", "error", "-show_chapters", "-show_entries"])
            .args(["chapter_tags=title:format_tags=title", "-of", "csv=p=0"])
            .arg(path)
            .output()
            .unwrap();
        String::from_utf8_lossy(&output.stdout).into_owned()
    }

    #[test]
    fn a_quiet_episode_ends_up_at_the_target_and_keeps_format_tags_and_chapters() {
        for suffix in ["mp3", "m4a"] {
            let dir =
                std::env::temp_dir().join(format!("podfetch-loudness-{}", uuid::Uuid::new_v4()));
            let Some(quiet) = tone(&dir, suffix, "-15dB") else {
                return;
            };
            let filter = normalizing_filter(&quiet).unwrap().expect("it is quiet");
            // Like the download: neither file has an extension.
            let input = dir.join("staging.part");
            std::fs::copy(&quiet, &input).unwrap();
            let output = dir.join("normalised.part");

            assert!(apply_filter(&input, &output, suffix, &filter).unwrap());

            assert_eq!(
                normalizing_filter(&output).unwrap(),
                None,
                "{suffix}: within the tolerance, a second run would change nothing"
            );
            assert_eq!(probe(&output).unwrap().0, probe(&quiet).unwrap().0);
            let kept = chapters_and_title(&output);
            for text in ["Eins", "Zwei", "Folge"] {
                assert!(kept.contains(text), "{suffix}: {text} missing in {kept}");
            }
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    #[test]
    fn a_format_it_cannot_keep_is_left_alone() {
        let dir = std::env::temp_dir().join(format!("podfetch-loudness-{}", uuid::Uuid::new_v4()));
        let Some(wav) = tone(&dir, "wav", "-15dB") else {
            return;
        };
        let output = dir.join("normalised.part");

        assert!(!apply_filter(&wav, &output, "wav", "volume=3dB").unwrap());

        assert!(!output.exists());
        let _ = std::fs::remove_dir_all(dir);
    }
}
