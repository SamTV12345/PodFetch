//! Leaving episodes out by their length: a podcast's minimum and maximum
//! duration (a YouTube channel's Shorts, say) decide, as the feed is read,
//! whether a new episode is shown or hidden.
//!
//! The catalog does not know the podcast settings (they belong to another
//! part of the server) and does not run yt-dlp. It declares what it needs as
//! two ports; the web crate implements them.

use crate::domain::podcast_episode::{PodcastEpisode, PodcastEpisodeRepository};
use crate::domain::visibility::{DurationLimits, HiddenReason};
use common_infrastructure::error::CustomError;
use std::sync::Arc;
use uuid::Uuid;

/// The duration limits of a podcast.
pub trait DurationLimitSource: Send + Sync {
    fn limits(&self, podcast_id: Uuid) -> Result<DurationLimits, CustomError>;
}

/// The length of a YouTube video, asked before anything is downloaded.
pub trait VideoDurations: Send + Sync {
    /// The video's length in seconds; `None` when YouTube gives none (a live
    /// stream, a premiere that has not begun).
    fn seconds(&self, video_id: &str) -> Result<Option<u32>, CustomError>;
}

/// The two ports together.
#[derive(Clone)]
pub struct DurationFilter {
    pub limits: Arc<dyn DurationLimitSource>,
    pub durations: Arc<dyn VideoDurations>,
}

/// What the limits decide for a new episode.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Admission {
    /// Show it. Carries its length when that is known.
    Show(Option<u32>),
    /// Hide it for the reason, its length being `seconds`.
    Hide { reason: HiddenReason, seconds: u32 },
    /// Its length could not be asked for now: leave it out of the catalog, so
    /// the next refresh asks again.
    Retry,
}

/// Decides new episodes against one podcast's limits during one refresh.
pub struct Admitter<'a> {
    filter: &'a DurationFilter,
    limits: DurationLimits,
    /// Once yt-dlp has failed, the rest of this refresh does not try it again:
    /// a missing or blocked yt-dlp would otherwise make every item wait for a
    /// failure of its own.
    durations_failed: bool,
}

impl<'a> Admitter<'a> {
    pub fn new(filter: &'a DurationFilter, podcast_id: Uuid) -> Result<Self, CustomError> {
        Ok(Self {
            filter,
            limits: filter.limits.limits(podcast_id)?,
            durations_failed: false,
        })
    }

    /// Whether the podcast has limits at all.
    pub fn is_limiting(&self) -> bool {
        !self.limits.is_unlimited()
    }

    /// The decision for an item whose feed states `feed_seconds` (0: it does
    /// not) and which is the YouTube video `video_id`, if it is one.
    pub fn admit(&mut self, feed_seconds: u32, video_id: Option<&str>) -> Admission {
        if !self.is_limiting() {
            return Admission::Show(None);
        }
        let seconds = if feed_seconds > 0 {
            Some(feed_seconds)
        } else if let Some(video_id) = video_id {
            if self.durations_failed {
                return Admission::Retry;
            }
            match self.filter.durations.seconds(video_id) {
                Ok(seconds) => seconds,
                Err(error) => {
                    tracing::warn!(
                        "The length of video {video_id} is unknown, its episode waits for the \
                         next refresh: {error}"
                    );
                    self.durations_failed = true;
                    return Admission::Retry;
                }
            }
        } else {
            None
        };
        match seconds {
            None => Admission::Show(None),
            Some(seconds) => match self.limits.verdict(seconds) {
                Some(reason) => Admission::Hide { reason, seconds },
                None => Admission::Show(Some(seconds)),
            },
        }
    }
}

/// Shows again the hidden episodes of a podcast that its limits now allow, and
/// gives the others the reason that applies now. Episodes whose length is not
/// known are left as they are. Returns how many changed.
///
/// Episodes that are shown are never hidden afterwards: they may be
/// downloaded or listened to already.
pub fn reevaluate<R>(
    episodes: &R,
    podcast_id: Uuid,
    limits: DurationLimits,
) -> Result<usize, CustomError>
where
    R: PodcastEpisodeRepository,
    R::Error: Into<CustomError>,
{
    let mut changed = 0;
    for episode in episodes
        .find_hidden_by_podcast_id(podcast_id)
        .map_err(Into::into)?
    {
        let Some(new_reason) = new_reason(&episode, limits) else {
            continue;
        };
        episodes
            .set_hidden_reason(episode.id, new_reason)
            .map_err(Into::into)?;
        changed += 1;
    }
    Ok(changed)
}

/// What a hidden episode's reason becomes under `limits`: `Some(None)` to show
/// it, `Some(Some(reason))` to hide it for another reason, `None` to leave it.
fn new_reason(episode: &PodcastEpisode, limits: DurationLimits) -> Option<Option<HiddenReason>> {
    let seconds = u32::try_from(episode.total_time).ok().filter(|s| *s > 0)?;
    let verdict = limits.verdict(seconds);
    (verdict != episode.hidden_reason).then_some(verdict)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    struct Fixed(DurationLimits);
    impl DurationLimitSource for Fixed {
        fn limits(&self, _: Uuid) -> Result<DurationLimits, CustomError> {
            Ok(self.0)
        }
    }

    /// Answers from a list and counts the questions.
    struct Videos {
        answers: Vec<(&'static str, Result<Option<u32>, ()>)>,
        asked: Mutex<Vec<String>>,
    }
    impl VideoDurations for Videos {
        fn seconds(&self, video_id: &str) -> Result<Option<u32>, CustomError> {
            self.asked.lock().unwrap().push(video_id.to_owned());
            match self.answers.iter().find(|(id, _)| *id == video_id) {
                Some((_, Ok(seconds))) => Ok(*seconds),
                _ => Err(common_infrastructure::error::CustomErrorInner::Unknown(
                    common_infrastructure::error::ErrorSeverity::Warning,
                )
                .into()),
            }
        }
    }

    fn filter(
        limits: DurationLimits,
        answers: Vec<(&'static str, Result<Option<u32>, ()>)>,
    ) -> (DurationFilter, Arc<Videos>) {
        let videos = Arc::new(Videos {
            answers,
            asked: Mutex::new(Vec::new()),
        });
        (
            DurationFilter {
                limits: Arc::new(Fixed(limits)),
                durations: videos.clone(),
            },
            videos,
        )
    }

    const FIVE_MINUTES: DurationLimits = DurationLimits {
        min_seconds: Some(300),
        max_seconds: None,
    };

    #[test]
    fn a_short_video_is_hidden_and_a_long_one_shown() {
        let (filter, _) = filter(
            FIVE_MINUTES,
            vec![("short", Ok(Some(45))), ("long", Ok(Some(1800)))],
        );
        let mut admitter = Admitter::new(&filter, Uuid::new_v4()).unwrap();
        assert_eq!(
            admitter.admit(0, Some("short")),
            Admission::Hide {
                reason: HiddenReason::TooShort,
                seconds: 45
            }
        );
        assert_eq!(admitter.admit(0, Some("long")), Admission::Show(Some(1800)));
    }

    #[test]
    fn without_limits_yt_dlp_is_not_asked() {
        let (filter, videos) = filter(DurationLimits::default(), vec![]);
        let mut admitter = Admitter::new(&filter, Uuid::new_v4()).unwrap();
        assert_eq!(admitter.admit(0, Some("anything")), Admission::Show(None));
        assert!(videos.asked.lock().unwrap().is_empty());
    }

    #[test]
    fn the_length_the_feed_states_is_not_asked_for() {
        let (filter, videos) = filter(FIVE_MINUTES, vec![]);
        let mut admitter = Admitter::new(&filter, Uuid::new_v4()).unwrap();
        assert_eq!(
            admitter.admit(60, None),
            Admission::Hide {
                reason: HiddenReason::TooShort,
                seconds: 60
            }
        );
        assert_eq!(
            admitter.admit(600, Some("video")),
            Admission::Show(Some(600))
        );
        assert!(videos.asked.lock().unwrap().is_empty());
    }

    #[test]
    fn a_video_without_a_length_is_shown() {
        let (filter, _) = filter(FIVE_MINUTES, vec![("live", Ok(None))]);
        let mut admitter = Admitter::new(&filter, Uuid::new_v4()).unwrap();
        assert_eq!(admitter.admit(0, Some("live")), Admission::Show(None));
        assert_eq!(admitter.admit(0, None), Admission::Show(None));
    }

    #[test]
    fn after_one_failure_the_refresh_stops_asking() {
        let (filter, videos) = filter(FIVE_MINUTES, vec![("fine", Ok(Some(900)))]);
        let mut admitter = Admitter::new(&filter, Uuid::new_v4()).unwrap();
        assert_eq!(admitter.admit(0, Some("broken")), Admission::Retry);
        // "fine" would answer, but one failed call is enough to give up for
        // this refresh.
        assert_eq!(admitter.admit(0, Some("fine")), Admission::Retry);
        assert_eq!(*videos.asked.lock().unwrap(), vec!["broken".to_owned()]);
    }

    fn hidden(total_time: i32, reason: HiddenReason) -> PodcastEpisode {
        PodcastEpisode {
            total_time,
            hidden_reason: Some(reason),
            ..PodcastEpisode::default()
        }
    }

    #[test]
    fn a_lower_minimum_shows_the_episode_again() {
        let limits = DurationLimits {
            min_seconds: Some(30),
            max_seconds: None,
        };
        assert_eq!(
            new_reason(&hidden(45, HiddenReason::TooShort), limits),
            Some(None)
        );
    }

    #[test]
    fn an_episode_keeps_its_reason_while_it_applies() {
        assert_eq!(
            new_reason(&hidden(45, HiddenReason::TooShort), FIVE_MINUTES),
            None
        );
    }

    #[test]
    fn an_episode_gets_the_reason_that_applies_now() {
        let limits = DurationLimits {
            min_seconds: None,
            max_seconds: Some(30),
        };
        assert_eq!(
            new_reason(&hidden(45, HiddenReason::TooShort), limits),
            Some(Some(HiddenReason::TooLong))
        );
    }

    #[test]
    fn an_episode_of_unknown_length_is_left_alone() {
        assert_eq!(
            new_reason(
                &hidden(0, HiddenReason::TooShort),
                DurationLimits::default()
            ),
            None
        );
    }
}
