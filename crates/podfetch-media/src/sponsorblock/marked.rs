//! Finding an ad someone marked again in other episodes, by its text.
//!
//! The same recording is not transcribed the same way twice, so an ad counts
//! as found when most of its words are there in the same order.

use super::detect::TimedText;
use super::domain::MarkedAd;
use std::collections::HashMap;

/// Shorter texts would match ordinary speech.
pub const MIN_WORDS: usize = 12;
/// How many of the ad's words may be missing, added or different.
const MAX_ERROR_PERCENT: usize = 40;

/// A marked ad found in an episode.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarkedAdHit {
    pub ad_id: String,
    pub start_ms: i64,
    pub end_ms: i64,
}

#[derive(Debug, PartialEq)]
struct TimedWord {
    word: String,
    start_ms: i64,
    end_ms: i64,
}

/// Whether the script writes words without spaces between them; each
/// character then counts as a word.
fn stands_alone(c: char) -> bool {
    matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}' | '\u{f900}'..='\u{faff}')
}

/// The words of a text, without case and punctuation.
pub fn words(text: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    for c in text.chars().flat_map(char::to_lowercase) {
        if c.is_alphanumeric() && !stands_alone(c) {
            word.push(c);
        } else if !matches!(c, '\'' | '’') {
            // "don't" and "dont" are the same word.
            if !word.is_empty() {
                words.push(std::mem::take(&mut word));
            }
            if stands_alone(c) {
                words.push(c.to_string());
            }
        }
    }
    if !word.is_empty() {
        words.push(word);
    }
    words
}

/// The words of a transcript. A line only has a start and an end, so its
/// words are spread evenly between them.
fn timed_words(lines: &[TimedText<'_>]) -> Vec<TimedWord> {
    let mut timed = Vec::new();
    for line in lines {
        let words = words(line.text);
        let count = words.len() as i64;
        let length = (line.end_ms - line.start_ms).max(0);
        for (i, word) in (0i64..).zip(words) {
            timed.push(TimedWord {
                word,
                start_ms: line.start_ms + length * i / count,
                end_ms: line.start_ms + length * (i + 1) / count,
            });
        }
    }
    timed
}

/// Every place in the transcript where one of the ads is read.
pub fn find_marked_ads(lines: &[TimedText<'_>], ads: &[MarkedAd]) -> Vec<MarkedAdHit> {
    let episode = timed_words(lines);
    // Every word is compared with every word of the ads: numbers are quicker.
    let mut numbers: HashMap<&str, usize> = HashMap::new();
    let numbered: Vec<usize> = episode
        .iter()
        .map(|timed| {
            let next = numbers.len();
            *numbers.entry(&timed.word).or_insert(next)
        })
        .collect();

    let mut hits = Vec::new();
    for ad in ads {
        let ad_words: Vec<Option<usize>> = words(&ad.text)
            .iter()
            .map(|word| numbers.get(word.as_str()).copied())
            .collect();
        for (first, last) in find_ad(&numbered, &ad_words) {
            hits.push(MarkedAdHit {
                ad_id: ad.id.clone(),
                start_ms: episode[first].start_ms,
                end_ms: episode[last].end_ms,
            });
        }
    }
    hits.sort_by_key(|hit| hit.start_ms);
    hits
}

/// The best way to read the first words of the ad up to a word of the episode.
#[derive(Clone, Copy)]
struct Reading {
    /// Words that are missing, added or different.
    errors: usize,
    /// Where in the episode it starts.
    first: usize,
}

/// The first and the last word of every reading of the ad, in order and
/// without overlaps.
///
/// This is Sellers' algorithm: the edit distance between the ad and any
/// stretch of the episode, in words. It keeps one column of the table, so
/// the memory is that of the ad. A word the episode doesn't have is `None`.
fn find_ad(episode: &[usize], ad: &[Option<usize>]) -> Vec<(usize, usize)> {
    if ad.len() < MIN_WORDS {
        return Vec::new();
    }
    let max_errors = ad.len() * MAX_ERROR_PERCENT / 100;
    let mut column: Vec<Reading> = (0..=ad.len())
        .map(|errors| Reading { errors, first: 0 })
        .collect();
    let mut found: Vec<(Reading, usize)> = Vec::new();

    for (here, heard) in episode.iter().enumerate() {
        // An ad can start at any word: nothing of it read yet, no errors.
        let mut diagonal = column[0];
        column[0] = Reading {
            errors: 0,
            first: here + 1,
        };
        for (i, word) in ad.iter().enumerate() {
            let different = Reading {
                errors: diagonal.errors + usize::from(*word != Some(*heard)),
                ..diagonal
            };
            let added = Reading {
                errors: column[i + 1].errors + 1,
                ..column[i + 1]
            };
            let missing = Reading {
                errors: column[i].errors + 1,
                ..column[i]
            };
            diagonal = column[i + 1];
            column[i + 1] = [added, missing].into_iter().fold(different, |best, other| {
                if other.errors < best.errors {
                    other
                } else {
                    best
                }
            });
        }

        let reading = column[ad.len()];
        if reading.errors > max_errors {
            continue;
        }
        // Around the best end of a reading the others are nearly as good.
        match found.last_mut() {
            Some((best, last)) if reading.first <= *last => {
                if reading.errors < best.errors {
                    (*best, *last) = (reading, here);
                }
            }
            _ => found.push((reading, here)),
        }
    }
    found
        .into_iter()
        .map(|(reading, last)| (reading.first, last))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const AD: &str = "Covered California makes it easy to find a health plan that fits \
        your budget. Financial help is available, so see if you qualify today. \
        Visit covered california dot com to enroll before January thirty first.";

    const SHOW: &str = "The king had two sons and the younger one wanted the throne for \
        himself. He asked a monk for advice, and what the monk told him changed the \
        history of the whole valley for the next hundred years.";

    fn ad(id: &str, text: &str) -> MarkedAd {
        MarkedAd {
            id: id.to_string(),
            podcast_id: "p1".to_string(),
            text: text.to_string(),
            created_at: chrono::NaiveDateTime::default(),
        }
    }

    /// The texts one after the other, ten seconds each.
    fn transcript<'a>(texts: &[&'a str]) -> Vec<TimedText<'a>> {
        (0i64..)
            .zip(texts)
            .map(|(i, text)| TimedText {
                start_ms: i * 10_000,
                end_ms: (i + 1) * 10_000,
                text,
            })
            .collect()
    }

    fn spans(texts: &[&str], ads: &[MarkedAd]) -> Vec<(i64, i64)> {
        find_marked_ads(&transcript(texts), ads)
            .iter()
            .map(|hit| (hit.start_ms, hit.end_ms))
            .collect()
    }

    #[test]
    fn the_same_ad_is_found_wherever_it_is_read() {
        assert_eq!(
            spans(&[AD, SHOW, SHOW, AD], &[ad("a", AD)]),
            [(0, 10_000), (30_000, 40_000)]
        );
    }

    #[test]
    fn an_ad_read_twice_in_a_row_is_two_ads() {
        assert_eq!(
            spans(&[SHOW, AD, AD], &[ad("a", AD)]),
            [(10_000, 20_000), (20_000, 30_000)]
        );
    }

    #[test]
    fn words_heard_differently_do_not_hide_an_ad() {
        let heard = "Covered California makes it easier to find a health plan that fits \
            your budget. Financial help's available, so see if you qualify today. \
            Visit cover California dot com to enroll before January 31st.";
        let found = spans(&[SHOW, heard, SHOW], &[ad("a", AD)]);
        assert_eq!(found.len(), 1);
        let (start, end) = found[0];
        assert!((9_000..=11_000).contains(&start), "start {start}");
        assert!((19_000..=21_000).contains(&end), "end {end}");
    }

    #[test]
    fn the_show_and_other_ads_are_left_alone() {
        let other = "Hugo makes car insurance easy. Pay only for the days you drive, \
            find a plan that fits your budget, and see if you qualify today at \
            with hugo dot com.";
        assert_eq!(spans(&[SHOW, other, SHOW], &[ad("a", AD)]), []);
        // A sentence about the advertiser is not its ad.
        assert_eq!(
            spans(
                &["I once looked for a health plan at covered california dot com."],
                &[ad("a", AD)]
            ),
            []
        );
    }

    #[test]
    fn an_ad_cut_by_the_lines_of_the_transcript_keeps_its_place() {
        let line = format!("{SHOW} {AD} {SHOW}");
        let found = find_marked_ads(
            &[TimedText {
                start_ms: 0,
                end_ms: 100_000,
                text: &line,
            }],
            &[ad("a", AD)],
        );
        let show = words(SHOW).len() as i64;
        let total = words(&line).len() as i64;
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].start_ms, 100_000 * show / total);
        assert_eq!(found[0].end_ms, 100_000 * (total - show) / total);
    }

    #[test]
    fn each_hit_names_its_ad() {
        let ids: Vec<String> =
            find_marked_ads(&transcript(&[SHOW, AD]), &[ad("show", SHOW), ad("ad", AD)])
                .into_iter()
                .map(|hit| hit.ad_id)
                .collect();
        assert_eq!(ids, ["show", "ad"]);
    }

    #[test]
    fn texts_without_spaces_are_compared_by_character() {
        let ad_text = "本节目由某某保险赞助现在注册即可享受优惠";
        assert_eq!(
            spans(
                &["国王有两个儿子小儿子想要王位", ad_text],
                &[ad("a", ad_text)]
            ),
            [(10_000, 20_000)]
        );
    }

    #[test]
    fn empty_input_finds_nothing() {
        assert_eq!(spans(&[], &[ad("a", AD)]), []);
        assert_eq!(spans(&[""], &[ad("a", AD)]), []);
        assert_eq!(spans(&[SHOW], &[ad("a", "")]), []);
    }
}
