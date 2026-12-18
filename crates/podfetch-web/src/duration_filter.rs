//! The ports of the catalog's duration filter: a podcast's limits come from
//! its settings, a YouTube video's length from yt-dlp.

use crate::media::PodcastSettingsRepo;
use common_infrastructure::config::EnvironmentService;
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use common_infrastructure::ytdlp::YtDlp;
use podfetch_catalog::domain::visibility::DurationLimits;
use podfetch_catalog::feed::duration_filter::{DurationLimitSource, VideoDurations};
use podfetch_catalog::feed::youtube;
use std::sync::Arc;
use uuid::Uuid;

/// The limits a podcast's settings state. A missing, zero or negative value
/// is no limit on that side.
pub fn limits_of(min_seconds: Option<i32>, max_seconds: Option<i32>) -> DurationLimits {
    let positive = |seconds: Option<i32>| {
        seconds
            .and_then(|seconds| u32::try_from(seconds).ok())
            .filter(|seconds| *seconds > 0)
    };
    DurationLimits {
        min_seconds: positive(min_seconds),
        max_seconds: positive(max_seconds),
    }
}

/// Rejects limits that cannot be met: a negative one, or a minimum above the
/// maximum, which would hide every episode.
pub fn validate(min_seconds: Option<i32>, max_seconds: Option<i32>) -> Result<(), CustomError> {
    let reject = |message: &str| {
        Err(CustomErrorInner::BadRequest(message.to_owned(), ErrorSeverity::Info).into())
    };
    if min_seconds.is_some_and(|seconds| seconds < 0)
        || max_seconds.is_some_and(|seconds| seconds < 0)
    {
        return reject("The duration limits must not be negative");
    }
    let limits = limits_of(min_seconds, max_seconds);
    match (limits.min_seconds, limits.max_seconds) {
        (Some(min), Some(max)) if min > max => {
            reject("The minimum duration must not be longer than the maximum")
        }
        _ => Ok(()),
    }
}

/// The limits of a podcast, read from its settings when a feed is refreshed.
pub struct SettingsLimits(pub PodcastSettingsRepo);

impl DurationLimitSource for SettingsLimits {
    fn limits(&self, podcast_id: Uuid) -> Result<DurationLimits, CustomError> {
        Ok(self
            .0
            .get_settings(podcast_id)?
            .map_or_else(DurationLimits::default, |setting| {
                limits_of(setting.min_duration_seconds, setting.max_duration_seconds)
            }))
    }
}

/// The length of a YouTube video, asked of yt-dlp.
pub struct YtDlpDurations(pub Arc<EnvironmentService>);

impl VideoDurations for YtDlpDurations {
    fn seconds(&self, video_id: &str) -> Result<Option<u32>, CustomError> {
        YtDlp::from(self.0.as_ref()).duration_seconds(&youtube::watch_url(video_id))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_zero_or_missing_limit_is_no_limit() {
        assert_eq!(
            limits_of(Some(0), None),
            DurationLimits {
                min_seconds: None,
                max_seconds: None
            }
        );
        assert_eq!(
            limits_of(Some(300), Some(-1)),
            DurationLimits {
                min_seconds: Some(300),
                max_seconds: None
            }
        );
    }

    #[test]
    fn limits_that_cannot_be_met_are_rejected() {
        assert!(validate(Some(300), Some(60)).is_err());
        assert!(validate(Some(-1), None).is_err());
        assert!(validate(None, Some(-5)).is_err());
    }

    #[test]
    fn sensible_limits_are_accepted() {
        assert!(validate(None, None).is_ok());
        assert!(validate(Some(300), None).is_ok());
        assert!(validate(Some(300), Some(300)).is_ok());
        assert!(validate(Some(60), Some(3600)).is_ok());
    }
}
