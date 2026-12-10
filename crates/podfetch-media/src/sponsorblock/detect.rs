//! Finding ads in any podcast, not only in YouTube videos: from chapters the
//! feed names as ads, and from sponsor reads in the transcript.
//!
//! Both are cheap and run when the player asks for an episode's segments, so
//! better rules apply to every episode at once without a rescan.

use regex::Regex;
use std::sync::LazyLock;

/// The longest stretch the transcript rules mark as one ad. Longer reads
/// exist, but past this the guess that it is still the same ad gets weak.
const MAX_TRANSCRIPT_AD_MS: i64 = 150_000;
/// Shorter hits are a sponsor mentioned in passing, not a read to skip.
const MIN_TRANSCRIPT_AD_MS: i64 = 10_000;
/// How far before a sponsor cue a "quick break" announcement may come.
const BREAK_LEAD_MS: i64 = 15_000;
/// Chapters are named by the publisher; still, an "ad" of ten minutes is
/// more likely a wrongly named chapter.
const MAX_CHAPTER_AD_MS: i64 = 600_000;

/// Where a detected ad comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AdSource {
    /// A chapter the feed titled as an ad.
    Chapter,
    /// A sponsor read found in the transcript.
    Transcript,
}

impl AdSource {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Chapter => "chapters",
            Self::Transcript => "transcript",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DetectedAd {
    pub start_ms: i64,
    pub end_ms: i64,
    pub source: AdSource,
}

/// A transcript line with its time.
#[derive(Debug, Clone, Copy)]
pub struct TimedText<'a> {
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: &'a str,
}

/// A chapter with its time, in seconds as the catalog stores them.
#[derive(Debug, Clone, Copy)]
pub struct ChapterSpan<'a> {
    pub title: &'a str,
    pub start_secs: i64,
    /// 0 when the feed gave no end.
    pub end_secs: i64,
}

static AD_CHAPTER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^\W*(ads?|advert(isement)?s?|ad break|commercials?( break)?|sponsors?(ed)?|sponsor(ed)? (break|message|segment|read)|(pre|mid|post)-?rolls?|werbung|werbeblock|werbepause|anzeige|promo(tion)?)\W*$|\bsponsor(ed|s)?\b|\bwerbung\b",
    )
    .expect("valid regex")
});

/// Phrases that open a sponsor read.
static STARTS_AD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?ix)
        brought\ to\ you\ by
        | ^\W*sponsored\ by | (is|are)\ sponsored\ by | sponsored\ by\ our
        | (episode|show|podcast)\ is\ (also\ )?(supported|sponsored|presented|made\ possible)\ by
        | support\ for\ (this|the)\ (show|podcast|episode)\ (comes|is\ brought)
        | (today['’]?s|this\ week['’]?s|our)\ sponsors?\b
        | a\ (quick\ )?word\ from\ (our|today['’]?s)\ sponsors?
        | thanks\ (again\ )?to\ (our|today['’]?s)\ sponsors?
        | (präsentiert|unterstützt|gesponsert)\ (von|durch)
        | unser(e|em)?\ (werbe)?(partner|sponsor)
        | \bwerbung\b | \banzeige\b
        | in\ kooperation\ mit
        | mit\ freundlicher\ unterstützung
        ",
    )
    .expect("valid regex")
});

/// Phrases typical in the body of a read: codes, offers, sign-up URLs.
static CALL_TO_ACTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?ix)
        promo\ ?code | discount\ code | use\ (the\ )?code | (with|enter)\ (the\ )?code | code\ \w+\ at\ checkout
        | \bdot\ com\ (slash|/) | \b[a-z0-9-]+\.(com|io|co|net|org|de|fm|ai)/[a-z0-9-]+
        | free\ trial | first\ (month|order|box) | \d+\ ?(%|percent)\ off | money[-\ ]back
        | (go\ to|visit|head\ (over\ )?to|sign\ up\ at|check\ out)\ [a-z0-9-]+(\.|\ dot\ )(com|io|co|net|org|de)
        | rabattcode | gutscheincode | gutschein | mit\ dem\ code | \d+\ ?(%|prozent)\ rabatt
        | jetzt\ (unter|auf)\ [a-z0-9-]+\.(de|com)
        ",
    )
    .expect("valid regex")
});

/// Phrases that close a read and lead back to the show.
static ENDS_AD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?ix)
        back\ to\ (the|our)\ (show|episode|conversation|interview|story)
        | (and\ )?now\ back\ to | let['’]?s\ get\ back | and\ we['’]?re\ back
        | zurück\ zu(r|m)\ (sendung|folge|gespräch|thema) | (und\ )?jetzt\ (wieder\ )?zurück | weiter\ geht['’]?s
        ",
    )
    .expect("valid regex")
});

/// "Let's take a quick break" right before a read belongs to the ad.
static ANNOUNCES_BREAK: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(take|taking) a (quick|short) break|right (back|after this)|kurze (pause|werbepause)",
    )
    .expect("valid regex")
});

/// Chapters the feed titled as ads ("Sponsor", "Werbung", "Ad break" …).
pub fn ads_from_chapters(chapters: &[ChapterSpan<'_>], episode_ms: i64) -> Vec<DetectedAd> {
    let mut sorted: Vec<&ChapterSpan<'_>> = chapters.iter().collect();
    sorted.sort_by_key(|c| c.start_secs);
    let mut ads = Vec::new();
    for (i, chapter) in sorted.iter().enumerate() {
        if !AD_CHAPTER.is_match(chapter.title.trim()) {
            continue;
        }
        let start_ms = chapter.start_secs * 1000;
        let end_ms = if chapter.end_secs > chapter.start_secs {
            chapter.end_secs * 1000
        } else if let Some(next) = sorted.get(i + 1) {
            next.start_secs * 1000
        } else {
            episode_ms
        };
        if end_ms > start_ms && end_ms - start_ms <= MAX_CHAPTER_AD_MS {
            ads.push(DetectedAd {
                start_ms,
                end_ms,
                source: AdSource::Chapter,
            });
        }
    }
    ads
}

/// Sponsor reads in a transcript. A read starts at a phrase like "this
/// episode is brought to you by" and must contain an offer or URL, or end
/// with "back to the show", to count; it ends with its last such line.
pub fn ads_from_transcript(lines: &[TimedText<'_>]) -> Vec<DetectedAd> {
    let mut ads: Vec<DetectedAd> = Vec::new();
    let mut i = 0;
    while i < lines.len() {
        if !STARTS_AD.is_match(lines[i].text) {
            i += 1;
            continue;
        }
        let window_end = lines[i].start_ms + MAX_TRANSCRIPT_AD_MS;
        let mut last_cue = i;
        let mut confirmed = false;
        let mut end_line = None;
        let mut j = i + 1;
        while j < lines.len() && lines[j].start_ms <= window_end {
            let text = lines[j].text;
            if ENDS_AD.is_match(text) {
                end_line = Some(j);
                confirmed = true;
                break;
            }
            if CALL_TO_ACTION.is_match(text) || STARTS_AD.is_match(text) {
                last_cue = j;
                confirmed = true;
            }
            j += 1;
        }
        if CALL_TO_ACTION.is_match(lines[i].text) {
            confirmed = true;
        }
        if !confirmed {
            i += 1;
            continue;
        }
        let last = end_line.unwrap_or_else(|| finish_sentence(lines, last_cue, window_end));
        let start = announced_break(lines, i).unwrap_or(i);
        let ad = DetectedAd {
            start_ms: lines[start].start_ms,
            end_ms: lines[last]
                .end_ms
                .min(lines[start].start_ms + MAX_TRANSCRIPT_AD_MS),
            source: AdSource::Transcript,
        };
        if ad.end_ms - ad.start_ms >= MIN_TRANSCRIPT_AD_MS {
            push_merged(&mut ads, ad);
        }
        i = last + 1;
    }
    ads
}

/// Lines often break mid-sentence: the read ends with the sentence the last
/// cue is in, at most a few lines and never past the window.
fn finish_sentence(lines: &[TimedText<'_>], from: usize, window_end: i64) -> usize {
    let mut last = from;
    for (k, line) in lines.iter().enumerate().skip(from).take(4) {
        if line.start_ms > window_end {
            break;
        }
        last = k;
        let text = line.text.trim_end();
        if text.ends_with(['.', '!', '?']) {
            break;
        }
    }
    last
}

/// A "quick break" line shortly before the read starts it instead.
fn announced_break(lines: &[TimedText<'_>], start: usize) -> Option<usize> {
    let from = lines[start].start_ms - BREAK_LEAD_MS;
    (start.saturating_sub(3)..start)
        .rev()
        .find(|&k| lines[k].start_ms >= from && ANNOUNCES_BREAK.is_match(lines[k].text))
}

fn push_merged(ads: &mut Vec<DetectedAd>, ad: DetectedAd) {
    if let Some(last) = ads.last_mut()
        && ad.start_ms <= last.end_ms + 2_000
    {
        last.end_ms = last.end_ms.max(ad.end_ms);
        return;
    }
    ads.push(ad);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Builds a transcript: one line every `step` seconds from `start`.
    fn transcript(
        start_secs: i64,
        step_secs: i64,
        lines: &[&'static str],
    ) -> Vec<TimedText<'static>> {
        lines
            .iter()
            .enumerate()
            .map(|(i, text)| {
                let start_ms = (start_secs + i as i64 * step_secs) * 1000;
                TimedText {
                    start_ms,
                    end_ms: start_ms + step_secs * 1000 - 200,
                    text,
                }
            })
            .collect()
    }

    fn spans(ads: &[DetectedAd]) -> Vec<(i64, i64)> {
        ads.iter()
            .map(|a| (a.start_ms / 1000, a.end_ms / 1000))
            .collect()
    }

    #[test]
    fn finds_a_mid_roll_read_up_to_back_to_the_show() {
        let lines = transcript(
            600,
            5,
            &[
                "so that was the moment everything changed.",
                "We'll get to what happened next, but first,",
                "this episode is brought to you by Linode.",
                "Linode makes cloud computing simple and affordable.",
                "Deploy a server in seconds with their friendly interface.",
                "Go to linode.com slash darknet and get a $100 credit.",
                "That's linode.com/darknet.",
                "And now back to the show.",
                "So the police showed up at his door the next morning.",
            ],
        );

        let ads = ads_from_transcript(&lines);

        assert_eq!(spans(&ads), vec![(610, 639)]);
        assert_eq!(ads[0].source, AdSource::Transcript);
    }

    #[test]
    fn includes_an_announced_break_and_stops_after_the_last_offer() {
        let lines = transcript(
            1200,
            4,
            &[
                "Let's take a quick break.",
                "Support for this podcast comes from Squarespace.",
                "Build a beautiful website in minutes.",
                "Head to squarespace.com for a free trial,",
                "and when you're ready, use code PODCAST for 10% off.",
                "Our guest today has been building robots for twenty years.",
                "Tell me how it all started.",
                "Well, it was a garage in Ohio and a soldering iron.",
            ],
        );

        assert_eq!(spans(&ads_from_transcript(&lines)), vec![(1200, 1219)]);
    }

    #[test]
    fn finds_german_reads() {
        let lines = transcript(
            30,
            5,
            &[
                "Diese Folge wird euch präsentiert von Nordkonto.",
                "Mit Nordkonto behaltet ihr eure Finanzen im Blick.",
                "Mit dem Code TONSPUR bekommt ihr drei Monate gratis.",
                "Alle Infos unter nordkonto.de/tonspur.",
                "Und jetzt zurück zur Folge.",
                "Also, Elon Musk hat gestern wieder etwas angekündigt.",
            ],
        );

        assert_eq!(spans(&ads_from_transcript(&lines)), vec![(30, 54)]);
    }

    #[test]
    fn a_sponsor_mentioned_without_an_offer_is_not_an_ad() {
        let lines = transcript(
            0,
            5,
            &[
                "Their research was sponsored by the university,",
                "which turned out to matter a lot later on.",
                "Because the university owned the patent.",
                "And that patent was worth millions.",
            ],
        );

        assert!(ads_from_transcript(&lines).is_empty());
    }

    #[test]
    fn offers_alone_without_a_sponsor_line_are_not_ads() {
        let lines = transcript(
            0,
            5,
            &[
                "Check out our shop, which is shop.darknetdiaries.com.",
                "You can also find the show at thisislow.com/podcast.",
                "Thanks for listening.",
            ],
        );

        assert!(ads_from_transcript(&lines).is_empty());
    }

    #[test]
    fn one_cue_with_everything_but_too_short_is_ignored() {
        let lines = [TimedText {
            start_ms: 0,
            end_ms: 4_000,
            text: "Sponsored by Acme, use code ACME for 10% off.",
        }];

        assert!(ads_from_transcript(&lines).is_empty());
    }

    #[test]
    fn a_read_without_an_end_is_cut_at_the_window() {
        let mut lines = transcript(
            0,
            10,
            &[
                "Today's sponsor is Acme.",
                "Go to acme.com/podcast for a free trial.",
            ],
        );
        // An offer every ten seconds for five minutes: never ends by itself.
        for k in 0..30 {
            lines.push(TimedText {
                start_ms: 20_000 + k * 10_000,
                end_ms: 29_000 + k * 10_000,
                text: "Use code ACME at checkout.",
            });
        }

        let ads = ads_from_transcript(&lines);

        assert_eq!(ads.len(), 1);
        assert_eq!(ads[0].start_ms, 0);
        assert!(ads[0].end_ms <= MAX_TRANSCRIPT_AD_MS);
    }

    #[test]
    fn back_to_back_reads_become_one_ad() {
        let lines = transcript(
            100,
            5,
            &[
                "This episode is sponsored by Acme.",
                "Visit acme.com for a free trial.",
                "This episode is also brought to you by Globex.",
                "Use code GLOBEX for 20% off.",
                "Now back to the show.",
            ],
        );

        assert_eq!(spans(&ads_from_transcript(&lines)), vec![(100, 124)]);
    }

    #[test]
    fn two_reads_far_apart_stay_two_ads() {
        let mut lines = transcript(
            0,
            5,
            &[
                "This show is brought to you by Acme.",
                "Use code ACME at checkout.",
                "Back to the show.",
            ],
        );
        lines.extend(transcript(
            1800,
            5,
            &[
                "Support for this show comes from Globex.",
                "Globex dot com slash podcast.",
                "And we’re back.",
            ],
        ));

        assert_eq!(
            spans(&ads_from_transcript(&lines)),
            vec![(0, 14), (1800, 1814)]
        );
    }

    #[test]
    fn chapters_named_as_ads_are_ads() {
        let chapters = [
            ChapterSpan {
                title: "Intro",
                start_secs: 0,
                end_secs: 60,
            },
            ChapterSpan {
                title: "Sponsor: Linode",
                start_secs: 60,
                end_secs: 120,
            },
            ChapterSpan {
                title: "The interview",
                start_secs: 120,
                end_secs: 0,
            },
            ChapterSpan {
                title: "Werbung",
                start_secs: 1500,
                end_secs: 0,
            },
            ChapterSpan {
                title: "Outro",
                start_secs: 1560,
                end_secs: 0,
            },
            ChapterSpan {
                title: "Ad break",
                start_secs: 1700,
                end_secs: 0,
            },
        ];

        let ads = ads_from_chapters(&chapters, 1_760_000);

        assert_eq!(spans(&ads), vec![(60, 120), (1500, 1560), (1700, 1760)]);
        assert!(ads.iter().all(|a| a.source == AdSource::Chapter));
    }

    #[test]
    fn ordinary_chapters_and_overlong_ads_are_left_alone() {
        let chapters = [
            ChapterSpan {
                title: "Adam's story",
                start_secs: 0,
                end_secs: 300,
            },
            ChapterSpan {
                title: "Advertising in the 1960s",
                start_secs: 300,
                end_secs: 900,
            },
            ChapterSpan {
                title: "Our sponsors",
                start_secs: 900,
                end_secs: 2000,
            },
        ];

        assert!(ads_from_chapters(&chapters, 2_000_000).is_empty());
    }
}
