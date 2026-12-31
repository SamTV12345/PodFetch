//! Parsers for the Podcasting-2.0 transcript formats (JSON, WebVTT, SRT, HTML).
//!
//! Each format is parsed by hand (no subtitle-parsing crate dependency, per the
//! project's declared plan deviation) into a flat list of [`TranscriptSegment`]s.
//! Parsing never panics: any malformed input yields a [`TranscriptParseError`].

use crate::domain::TranscriptSegment;
use regex::Regex;
use serde::Deserialize;
use std::sync::OnceLock;

/// The transcript formats defined by the Podcasting 2.0 namespace `<podcast:transcript>` tag.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TranscriptFormat {
    Json,
    Vtt,
    Srt,
    Html,
}

/// Parsing failed; the caller is expected to record this as a failed transcript status.
#[derive(Debug, thiserror::Error)]
pub enum TranscriptParseError {
    #[error("transcript contains no parsable segments")]
    Empty,
    #[error("invalid json transcript: {0}")]
    Json(#[from] serde_json::Error),
}

impl TranscriptFormat {
    /// Maps a mime type (primary) or, as a fallback, a URL's file extension to a format.
    /// Returns `None` when neither is recognized.
    pub fn detect(mime_type: &str, url: Option<&str>) -> Option<Self> {
        if let Some(format) = Self::from_mime(mime_type) {
            return Some(format);
        }
        url.and_then(Self::from_extension)
    }

    /// Preference rank when several transcript formats are offered for the same episode:
    /// smaller is better. Json=0 < Vtt=1 < Srt=2 < Html=3.
    pub fn preference_rank(&self) -> u8 {
        match self {
            TranscriptFormat::Json => 0,
            TranscriptFormat::Vtt => 1,
            TranscriptFormat::Srt => 2,
            TranscriptFormat::Html => 3,
        }
    }

    fn from_mime(mime_type: &str) -> Option<Self> {
        let mime = mime_type
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        match mime.as_str() {
            "application/json" | "text/json" => Some(TranscriptFormat::Json),
            "text/vtt" | "application/vtt" => Some(TranscriptFormat::Vtt),
            "application/srt" | "text/srt" | "application/x-subrip" | "text/x-srt" => {
                Some(TranscriptFormat::Srt)
            }
            "text/html" | "application/xhtml+xml" => Some(TranscriptFormat::Html),
            _ => None,
        }
    }

    fn from_extension(url: &str) -> Option<Self> {
        let path = url.split(['?', '#']).next().unwrap_or(url);
        let ext = path.rsplit('.').next()?.to_ascii_lowercase();
        match ext.as_str() {
            "json" => Some(TranscriptFormat::Json),
            "vtt" => Some(TranscriptFormat::Vtt),
            "srt" => Some(TranscriptFormat::Srt),
            "html" | "htm" => Some(TranscriptFormat::Html),
            _ => None,
        }
    }
}

/// Parses raw transcript bytes into segments. An error means the input was not
/// parsable as the given format (never a panic); the caller sets the transcript's
/// status accordingly.
pub fn parse(
    format: TranscriptFormat,
    raw: &[u8],
) -> Result<Vec<TranscriptSegment>, TranscriptParseError> {
    let segments = match format {
        TranscriptFormat::Json => parse_json(raw)?,
        TranscriptFormat::Vtt => parse_vtt(raw),
        TranscriptFormat::Srt => parse_srt(raw),
        TranscriptFormat::Html => parse_html(raw),
    };
    if segments.is_empty() {
        return Err(TranscriptParseError::Empty);
    }
    Ok(segments)
}

// ---------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct JsonTranscript {
    #[serde(default)]
    segments: Vec<JsonSegment>,
}

#[derive(Debug, Deserialize)]
struct JsonSegment {
    #[serde(default)]
    speaker: Option<String>,
    #[serde(rename = "startTime", default)]
    start_time: Option<f64>,
    #[serde(rename = "endTime", default)]
    end_time: Option<f64>,
    #[serde(default)]
    body: String,
}

fn parse_json(raw: &[u8]) -> Result<Vec<TranscriptSegment>, TranscriptParseError> {
    let doc: JsonTranscript = serde_json::from_slice(raw)?;
    Ok(doc
        .segments
        .into_iter()
        .enumerate()
        .map(|(idx, seg)| TranscriptSegment {
            idx: idx as i32,
            start_ms: seg.start_time.map(seconds_to_ms),
            end_ms: seg.end_time.map(seconds_to_ms),
            speaker: seg.speaker.filter(|s| !s.trim().is_empty()),
            text: seg.body,
        })
        .collect())
}

fn seconds_to_ms(seconds: f64) -> i32 {
    let ms = (seconds * 1000.0).round();
    if ms.is_finite() {
        ms.clamp(i32::MIN as f64, i32::MAX as f64) as i32
    } else {
        0
    }
}

// ---------------------------------------------------------------------------
// Timestamp helpers shared by VTT and SRT
// ---------------------------------------------------------------------------

fn timestamp_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})$").expect("a valid regex")
    })
}

/// Parses `HH:MM:SS.mmm`/`HH:MM:SS,mmm` or the hour-less `MM:SS.mmm` form into milliseconds.
fn parse_timestamp(s: &str) -> Option<i32> {
    let caps = timestamp_regex().captures(s.trim())?;
    let hours: i64 = match caps.get(1) {
        Some(m) => m.as_str().parse().ok()?,
        None => 0,
    };
    let minutes: i64 = caps[2].parse().ok()?;
    let seconds: i64 = caps[3].parse().ok()?;
    let millis: i64 = caps[4].parse().ok()?;

    // Use checked arithmetic to prevent overflow panic on adversarial input.
    let total_ms = hours
        .checked_mul(60)?
        .checked_add(minutes)?
        .checked_mul(60)?
        .checked_add(seconds)?
        .checked_mul(1000)?
        .checked_add(millis)?;

    i32::try_from(total_ms).ok()
}

/// Parses a `start --> end[ cue-settings]` line into (start_ms, end_ms).
fn parse_time_range(line: &str) -> Option<(i32, i32)> {
    let mut parts = line.splitn(2, "-->");
    let start = parts.next()?.trim();
    let rest = parts.next()?.trim();
    let end = rest.split_whitespace().next()?;
    let start_ms = parse_timestamp(start)?;
    let end_ms = parse_timestamp(end)?;
    Some((start_ms, end_ms))
}

fn normalize_line_endings(raw: &[u8]) -> String {
    String::from_utf8_lossy(raw)
        .replace("\r\n", "\n")
        .replace('\r', "\n")
}

// ---------------------------------------------------------------------------
// VTT
// ---------------------------------------------------------------------------

fn voice_tag_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^<v\s+([^>]+)>").expect("a valid regex"))
}

/// Extracts a `<v Speaker>` voice tag prefix and strips it (and any closing `</v>`) from the text.
fn extract_voice(text: &str) -> (Option<String>, String) {
    if let Some(caps) = voice_tag_regex().captures(text) {
        let speaker = decode_entities(&caps[1]).trim().to_string();
        let stripped = voice_tag_regex().replace(text, "").replace("</v>", "");
        (Some(speaker), stripped)
    } else {
        (None, text.to_string())
    }
}

fn parse_vtt(raw: &[u8]) -> Vec<TranscriptSegment> {
    let normalized = normalize_line_endings(raw);
    let mut segments = Vec::new();

    for block in normalized.split("\n\n") {
        let block = block.trim();
        if block.is_empty()
            || block.starts_with("WEBVTT")
            || block.starts_with("NOTE")
            || block.starts_with("STYLE")
        {
            continue;
        }

        let mut lines = block.lines();
        let mut timing_line = None;
        for line in lines.by_ref() {
            if line.contains("-->") {
                timing_line = Some(line);
                break;
            }
        }
        let Some(timing_line) = timing_line else {
            continue;
        };
        let Some((start_ms, end_ms)) = parse_time_range(timing_line) else {
            continue;
        };

        let text_lines: Vec<&str> = lines.collect();
        let raw_text = text_lines.join(" ");
        let (speaker, text) = extract_voice(raw_text.trim());
        let text = decode_entities(&text).trim().to_string();
        if text.is_empty() {
            continue;
        }

        segments.push(TranscriptSegment {
            idx: segments.len() as i32,
            start_ms: Some(start_ms),
            end_ms: Some(end_ms),
            speaker,
            text,
        });
    }

    segments
}

// ---------------------------------------------------------------------------
// SRT
// ---------------------------------------------------------------------------

fn parse_srt(raw: &[u8]) -> Vec<TranscriptSegment> {
    let normalized = normalize_line_endings(raw);
    let mut segments = Vec::new();

    for block in normalized.split("\n\n") {
        let block = block.trim();
        if block.is_empty() {
            continue;
        }

        let mut lines = block.lines();
        let Some(first) = lines.next() else {
            continue;
        };
        // The cue index line (a plain number) is optional; skip it if present.
        let timing_line = if first.contains("-->") {
            first
        } else {
            match lines.next() {
                Some(l) => l,
                None => continue,
            }
        };
        let Some((start_ms, end_ms)) = parse_time_range(timing_line) else {
            continue;
        };

        let text_lines: Vec<&str> = lines.collect();
        let text = text_lines.join(" ").trim().to_string();
        if text.is_empty() {
            continue;
        }

        segments.push(TranscriptSegment {
            idx: segments.len() as i32,
            start_ms: Some(start_ms),
            end_ms: Some(end_ms),
            speaker: None,
            text,
        });
    }

    segments
}

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------

/// A `<p>` with the `<cite>` (1) and `<time>` (2) that stand directly before it.
/// Only whitespace may come between them: a `<cite>` or `<time>` elsewhere on
/// the page is a title or a date, not a label. Of a repeated tag, the group
/// holds the last one.
fn p_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?isx)
            (?: <cite(?:\s[^<>]*)?> ([^<]*) </cite> \s*
              | <time(?:\s[^<>]*)?> ([^<]*) </time> \s* )*
            <p[^>]*> (.*?) </p>",
        )
        .expect("a valid regex")
    })
}

fn cite_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?is)<cite[^>]*>(.*?)</cite>").expect("a valid regex"))
}

fn time_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?is)<time[^>]*>(.*?)</time>").expect("a valid regex"))
}

fn line_break_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)<br(?:[\s/][^<>]*)?>").expect("a valid regex"))
}

fn tag_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?is)<[^>]+>").expect("a valid regex"))
}

/// Parses `H:MM:SS` or `M:SS` (as used inside `<time>`) into milliseconds.
fn parse_html_time(s: &str) -> Option<i32> {
    let parts: Vec<&str> = s.trim().split(':').collect();
    let (hours, minutes, seconds): (i64, i64, i64) = match parts.as_slice() {
        [h, m, s] => (h.parse().ok()?, m.parse().ok()?, s.parse().ok()?),
        [m, s] => (0, m.parse().ok()?, s.parse().ok()?),
        _ => return None,
    };

    // Use checked arithmetic to prevent overflow panic on adversarial input.
    let total_ms = hours
        .checked_mul(60)?
        .checked_add(minutes)?
        .checked_mul(60)?
        .checked_add(seconds)?
        .checked_mul(1000)?;

    i32::try_from(total_ms).ok()
}

fn decode_entities(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
}

fn parse_html_speaker(s: &str) -> Option<String> {
    let speaker = decode_entities(s);
    let speaker = speaker.trim().trim_end_matches(':').trim();
    (!speaker.is_empty()).then(|| speaker.to_string())
}

/// The Podcasting 2.0 format puts `<cite>` and `<time>` before the `<p>` they
/// belong to; without them there, the first ones inside it are used. A paragraph
/// with neither gets no speaker and no time: the format does not say that it
/// continues the previous one.
fn parse_html(raw: &[u8]) -> Vec<TranscriptSegment> {
    let text = String::from_utf8_lossy(raw);
    let mut segments = Vec::new();

    for caps in p_regex().captures_iter(&text) {
        let inner = &caps[3];
        let mut remainder = inner.to_string();

        let speaker = if let Some(cite) = caps.get(1) {
            parse_html_speaker(cite.as_str())
        } else {
            remainder = cite_regex().replace(&remainder, "").into_owned();
            cite_regex()
                .captures(inner)
                .and_then(|c| parse_html_speaker(&c[1]))
        };

        let start_ms = if let Some(time) = caps.get(2) {
            parse_html_time(time.as_str())
        } else {
            remainder = time_regex().replace(&remainder, "").into_owned();
            time_regex()
                .captures(inner)
                .and_then(|c| parse_html_time(&c[1]))
        };

        remainder = line_break_regex().replace_all(&remainder, " ").to_string();
        remainder = tag_regex().replace_all(&remainder, "").to_string();
        let text_val = decode_entities(&remainder).trim().to_string();
        if text_val.is_empty() {
            continue;
        }

        segments.push(TranscriptSegment {
            idx: segments.len() as i32,
            start_ms,
            end_ms: None,
            speaker,
            text: text_val,
        });
    }

    segments
}

#[cfg(test)]
mod tests {
    use super::*;

    // -- detect() -----------------------------------------------------------

    #[test]
    fn detect_matches_known_mime_types() {
        assert_eq!(
            TranscriptFormat::detect("text/vtt", None),
            Some(TranscriptFormat::Vtt)
        );
        assert_eq!(
            TranscriptFormat::detect("application/json", None),
            Some(TranscriptFormat::Json)
        );
        assert_eq!(
            TranscriptFormat::detect("application/srt", None),
            Some(TranscriptFormat::Srt)
        );
        assert_eq!(
            TranscriptFormat::detect("text/html", None),
            Some(TranscriptFormat::Html)
        );
    }

    #[test]
    fn detect_falls_back_to_url_extension_when_mime_is_generic() {
        assert_eq!(
            TranscriptFormat::detect("text/plain", Some("https://x/y.srt")),
            Some(TranscriptFormat::Srt)
        );
    }

    #[test]
    fn detect_returns_none_for_unsupported_mime_and_no_url() {
        assert_eq!(TranscriptFormat::detect("application/pdf", None), None);
    }

    #[test]
    fn detect_returns_none_when_neither_mime_nor_extension_match() {
        assert_eq!(
            TranscriptFormat::detect("application/pdf", Some("https://x/y.pdf")),
            None
        );
    }

    // -- preference_rank() ---------------------------------------------------

    #[test]
    fn preference_rank_orders_json_lowest_and_html_highest() {
        assert!(TranscriptFormat::Json.preference_rank() < TranscriptFormat::Vtt.preference_rank());
        assert!(TranscriptFormat::Vtt.preference_rank() < TranscriptFormat::Srt.preference_rank());
        assert!(TranscriptFormat::Srt.preference_rank() < TranscriptFormat::Html.preference_rank());
    }

    // -- JSON ------------------------------------------------------------------

    #[test]
    fn parses_json_segments() {
        let raw = include_bytes!("fixtures/sample.json");
        let segments = parse(TranscriptFormat::Json, raw).expect("sample.json should parse");

        assert_eq!(segments.len(), 2);

        assert_eq!(segments[0].idx, 0);
        assert_eq!(segments[0].start_ms, Some(500));
        assert_eq!(segments[0].end_ms, Some(4200));
        assert_eq!(segments[0].speaker, Some("Alice".to_string()));
        assert_eq!(segments[0].text, "Hello world");

        assert_eq!(segments[1].idx, 1);
        assert_eq!(segments[1].start_ms, Some(4200));
        assert_eq!(segments[1].end_ms, Some(8000));
        assert_eq!(segments[1].speaker, Some("Bob".to_string()));
        assert_eq!(segments[1].text, "Nice to meet you");
    }

    #[test]
    fn empty_json_returns_empty_error() {
        let raw = include_bytes!("fixtures/empty.json");
        let result = parse(TranscriptFormat::Json, raw);
        assert!(matches!(result, Err(TranscriptParseError::Empty)));
    }

    #[test]
    fn malformed_json_returns_json_error() {
        let raw = b"not json at all {";
        let result = parse(TranscriptFormat::Json, raw);
        assert!(matches!(result, Err(TranscriptParseError::Json(_))));
    }

    // -- VTT -------------------------------------------------------------------

    #[test]
    fn parses_vtt_segments_with_voice_tags_and_multiline_text() {
        let raw = include_bytes!("fixtures/sample.vtt");
        let segments = parse(TranscriptFormat::Vtt, raw).expect("sample.vtt should parse");

        assert_eq!(segments.len(), 2);

        assert_eq!(segments[0].idx, 0);
        assert_eq!(segments[0].start_ms, Some(500));
        assert_eq!(segments[0].end_ms, Some(4200));
        assert_eq!(segments[0].speaker, Some("Alice".to_string()));
        assert_eq!(segments[0].text, "Hello world");

        assert_eq!(segments[1].idx, 1);
        assert_eq!(segments[1].start_ms, Some(4200));
        assert_eq!(segments[1].end_ms, Some(8000));
        assert_eq!(segments[1].speaker, Some("Bob".to_string()));
        assert_eq!(
            segments[1].text,
            "Nice to meet you that continues on a second line"
        );
    }

    #[test]
    fn vtt_time_without_hours_is_supported() {
        let raw = b"WEBVTT\n\n01:02.500 --> 01:05.000\nShort form time\n";
        let segments = parse(TranscriptFormat::Vtt, raw).expect("should parse");
        assert_eq!(segments.len(), 1);
        assert_eq!(segments[0].start_ms, Some(62500));
        assert_eq!(segments[0].end_ms, Some(65000));
    }

    #[test]
    fn vtt_handles_crlf_line_endings() {
        let raw = b"WEBVTT\r\n\r\n00:00:01.000 --> 00:00:02.000\r\nHello\r\n";
        let segments = parse(TranscriptFormat::Vtt, raw).expect("should parse");
        assert_eq!(segments.len(), 1);
        assert_eq!(segments[0].start_ms, Some(1000));
        assert_eq!(segments[0].end_ms, Some(2000));
        assert_eq!(segments[0].text, "Hello");
    }

    #[test]
    fn broken_vtt_returns_error() {
        let raw = include_bytes!("fixtures/broken.vtt");
        let result = parse(TranscriptFormat::Vtt, raw);
        assert!(result.is_err());
    }

    #[test]
    fn vtt_entities_are_decoded_in_text_and_speaker() {
        let raw = b"WEBVTT\n\n00:01.000 --> 00:02.000\n<v Q&amp;A&nbsp;>Number one on the R&amp;B chart\n\n00:02.000 --> 00:03.000\n&nbsp;\n\n00:03.000 --> 00:04.000\nR&B, 1 &lt; 2, write &amp;lt;\n";
        let segments = parse(TranscriptFormat::Vtt, raw).expect("should parse");

        assert_eq!(segments.len(), 2);
        assert_eq!(segments[0].speaker, Some("Q&A".to_string()));
        assert_eq!(segments[0].text, "Number one on the R&B chart");
        assert_eq!(segments[1].idx, 1);
        assert_eq!(segments[1].speaker, None);
        assert_eq!(segments[1].text, "R&B, 1 < 2, write &lt;");
    }

    // -- SRT -------------------------------------------------------------------

    #[test]
    fn parses_srt_segments() {
        let raw = include_bytes!("fixtures/sample.srt");
        let segments = parse(TranscriptFormat::Srt, raw).expect("sample.srt should parse");

        assert_eq!(segments.len(), 2);

        assert_eq!(segments[0].idx, 0);
        assert_eq!(segments[0].start_ms, Some(500));
        assert_eq!(segments[0].end_ms, Some(4200));
        assert_eq!(segments[0].speaker, None);
        assert_eq!(segments[0].text, "Hello world");

        assert_eq!(segments[1].idx, 1);
        assert_eq!(segments[1].start_ms, Some(4200));
        assert_eq!(segments[1].end_ms, Some(8000));
        assert_eq!(segments[1].text, "Nice to meet you");
    }

    #[test]
    fn srt_handles_crlf_line_endings() {
        let raw = b"1\r\n00:00:01,000 --> 00:00:02,000\r\nHello\r\n";
        let segments = parse(TranscriptFormat::Srt, raw).expect("should parse");
        assert_eq!(segments.len(), 1);
        assert_eq!(segments[0].start_ms, Some(1000));
        assert_eq!(segments[0].text, "Hello");
    }

    // -- HTML ------------------------------------------------------------------

    #[test]
    fn parses_html_segments_decodes_entities_and_handles_missing_time() {
        let raw = include_bytes!("fixtures/sample.html");
        let segments = parse(TranscriptFormat::Html, raw).expect("sample.html should parse");

        assert_eq!(segments.len(), 3);

        assert_eq!(segments[0].idx, 0);
        assert_eq!(segments[0].start_ms, Some(0));
        assert_eq!(segments[0].speaker, Some("Alice".to_string()));
        assert_eq!(segments[0].text, "Hello world");

        assert_eq!(segments[1].idx, 1);
        assert_eq!(segments[1].start_ms, Some(4000));
        assert_eq!(segments[1].speaker, Some("Bob".to_string()));
        assert_eq!(segments[1].text, "Nice to meet you & you too");

        assert_eq!(segments[2].idx, 2);
        assert_eq!(segments[2].start_ms, None);
        assert_eq!(segments[2].speaker, None);
        assert_eq!(segments[2].text, "No time here, just narration.");
    }

    #[test]
    fn html_non_breaking_spaces_become_spaces() {
        assert_eq!(
            html_segments("<p>&nbsp;The <b>bottle</b>neck&nbsp;is</p><p>&nbsp;</p>"),
            [segment(None, None, "The bottleneck is")]
        );
        assert_eq!(
            html_segments("<cite>Meg:&nbsp;</cite><p>Hi.</p><cite>&nbsp;</cite><p>Bye.</p>"),
            [
                segment(Some("Meg"), None, "Hi."),
                segment(None, None, "Bye.")
            ]
        );
    }

    #[test]
    fn html_line_breaks_become_spaces() {
        assert_eq!(
            html_segments(
                "<p>I can't.<br>Everett:<BR />\nThe <b>bottle</b>neck<br-x> is</p><p><br></p>"
            ),
            [segment(None, None, "I can't. Everett: \nThe bottleneck is")]
        );
    }

    /// Speaker, start time and text of every segment.
    fn html_segments(raw: &str) -> Vec<(Option<String>, Option<i32>, String)> {
        parse(TranscriptFormat::Html, raw.as_bytes())
            .expect("should parse")
            .into_iter()
            .map(|segment| (segment.speaker, segment.start_ms, segment.text))
            .collect()
    }

    fn segment(
        speaker: Option<&str>,
        start_ms: Option<i32>,
        text: &str,
    ) -> (Option<String>, Option<i32>, String) {
        (speaker.map(str::to_string), start_ms, text.to_string())
    }

    #[test]
    fn html_speaker_and_time_before_the_paragraph_are_read() {
        // The snippet of the Podcasting 2.0 transcript documentation.
        let raw = b"<cite>Kevin:</cite>
<time>0:00</time>
<p>
  We have an update planned where we would like to give the ability to upload an
  artwork file for these videos
</p>
<cite>Alban :</cite>
<time>0:09</time>
<p>You're triggering Tom right now with a hey, here's a cool feature.</p>";
        let segments = parse(TranscriptFormat::Html, raw).expect("should parse");

        assert_eq!(segments.len(), 2);

        assert_eq!(segments[0].speaker, Some("Kevin".to_string()));
        assert_eq!(segments[0].start_ms, Some(0));
        assert_eq!(segments[0].end_ms, None);
        assert!(segments[0].text.starts_with("We have an update planned"));

        assert_eq!(segments[1].speaker, Some("Alban".to_string()));
        assert_eq!(segments[1].start_ms, Some(9000));
        assert_eq!(
            segments[1].text,
            "You're triggering Tom right now with a hey, here's a cool feature."
        );
    }

    #[test]
    fn html_label_is_read_with_attributes_uppercase_and_hours() {
        assert_eq!(
            html_segments(
                "<CITE class=\"a\">\n Kevin:\n</CITE><TIME\nid=\"t\"> 1:02:03 </TIME><P>Hi</P>"
            ),
            [segment(Some("Kevin"), Some(3_723_000), "Hi")]
        );
    }

    #[test]
    fn html_paragraph_without_a_label_does_not_inherit_one() {
        assert_eq!(
            html_segments("<cite>Kevin:</cite><time>0:05</time><p>One</p><p>Two</p>"),
            [
                segment(Some("Kevin"), Some(5000), "One"),
                segment(None, None, "Two")
            ]
        );
    }

    #[test]
    fn html_cite_and_time_that_do_not_touch_the_paragraph_are_no_label() {
        for before in [
            "<h1>Transcript of <cite>The Daily</cite></h1>",
            "<header>Published <time>12:30</time></header>",
            "<blockquote>To be <cite>Hamlet</cite></blockquote>",
            "<cite>Kevin:</cite><time>0:05</time><div>One</div>",
            "<cite>Kevin:</cite><time>0:05</time> and then",
            "<!-- <cite>Old</cite><time>0:01</time> -->",
        ] {
            assert_eq!(
                html_segments(&format!("{before}\n<p>Hi</p>")),
                [segment(None, None, "Hi")],
                "{before}"
            );
        }
    }

    #[test]
    fn html_label_is_not_completed_from_the_page_header() {
        assert_eq!(
            html_segments("<header><time>12:30</time></header><cite>Kevin</cite><p>Hi</p>"),
            [segment(Some("Kevin"), None, "Hi")]
        );
        assert_eq!(
            html_segments("<h1><cite>The Daily</cite></h1><time>0:05</time><p>Hi</p>"),
            [segment(None, Some(5000), "Hi")]
        );
    }

    #[test]
    fn html_cite_and_time_in_a_labelled_paragraph_are_part_of_the_text() {
        assert_eq!(
            html_segments(
                "<cite>Kevin:</cite><time>0:05</time><p>At <time>12:30</time> I read <cite>Dune</cite> again</p>"
            ),
            [segment(
                Some("Kevin"),
                Some(5000),
                "At 12:30 I read Dune again"
            )]
        );
    }

    #[test]
    fn html_label_can_be_split_between_before_and_inside_the_paragraph() {
        assert_eq!(
            html_segments("<time>0:05</time><p><cite>Kevin:</cite> Hi</p>"),
            [segment(Some("Kevin"), Some(5000), "Hi")]
        );
    }

    #[test]
    fn html_repeated_label_uses_the_one_closest_to_the_paragraph() {
        assert_eq!(
            html_segments(
                "<cite>A</cite><time>0:01</time>\n<cite>B</cite><time>0:02</time>\n<p>Hi</p>"
            ),
            [segment(Some("B"), Some(2000), "Hi")]
        );
    }

    #[test]
    fn html_label_that_is_not_closed_or_not_a_time_is_ignored() {
        assert_eq!(
            html_segments(
                "<cite>Kevin <time>0:05</time><p>One</p><cite>Alban</cite><time>soon</time><p>Two</p>"
            ),
            [
                segment(None, Some(5000), "One"),
                segment(Some("Alban"), None, "Two")
            ]
        );
    }

    // -- Overflow safety (checked arithmetic for adversarial timestamps) --------

    #[test]
    fn vtt_with_overflow_hour_value_skips_cue_and_returns_empty_error() {
        // 18-digit hour value would overflow i64 arithmetic without checked ops.
        // The malformed cue should be skipped; if no valid cues remain, parse returns Empty.
        let raw = b"WEBVTT\n\n200000000000000000:00:00.000 --> 00:00:04.200\nShould skip\n";
        let result = parse(TranscriptFormat::Vtt, raw);
        // Cue is skipped due to malformed timestamp; no other valid cues, so Empty error.
        assert!(matches!(result, Err(TranscriptParseError::Empty)));
    }

    #[test]
    fn html_with_overflow_hour_value_sets_start_ms_none_no_panic() {
        // <time>99999999999:00:00</time> would overflow i64 arithmetic.
        // With checked ops, parse_html_time returns None, and segment gets start_ms: None.
        let raw = b"<p><time>99999999999:00:00</time> Some text</p>";
        let segments = parse(TranscriptFormat::Html, raw).expect("should parse without panic");
        assert_eq!(segments.len(), 1);
        assert_eq!(
            segments[0].start_ms, None,
            "overflow should yield None, not panic"
        );
        assert_eq!(segments[0].text, "Some text");
    }

    #[test]
    fn srt_timestamp_just_above_i32_max_ms_skips_cue_as_malformed() {
        // 600 hours = 2160000 seconds = 2,160,000,000 milliseconds (> i32::MAX = 2,147,483,647).
        // After checked arithmetic succeeds but i32::try_from fails, cue is skipped.
        let raw = b"1\n600:00:00,000 --> 00:00:05,000\nText\n";
        let result = parse(TranscriptFormat::Srt, raw);
        // Cue is skipped (timestamp out of i32 range); no valid cues remain, so Empty.
        assert!(matches!(result, Err(TranscriptParseError::Empty)));
    }

    // -- error propagation across formats ---------------------------------------

    #[test]
    fn empty_input_for_vtt_srt_html_is_an_error() {
        assert!(matches!(
            parse(TranscriptFormat::Vtt, b"WEBVTT\n"),
            Err(TranscriptParseError::Empty)
        ));
        assert!(matches!(
            parse(TranscriptFormat::Srt, b""),
            Err(TranscriptParseError::Empty)
        ));
        assert!(matches!(
            parse(TranscriptFormat::Html, b"<p></p>"),
            Err(TranscriptParseError::Empty)
        ));
    }
}
