//! Which episodes a podcast leaves out of its listings, its feed and the
//! downloads, and why.

/// Why an episode is hidden. A hidden episode stays in the catalog, so the
/// next feed refresh knows it and does not examine it again, and it can come
/// back when its reason no longer applies.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HiddenReason {
    /// Shorter than the podcast's minimum duration.
    TooShort,
    /// Longer than the podcast's maximum duration.
    TooLong,
}

impl HiddenReason {
    /// The value stored in `podcast_episodes.hidden_reason`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::TooShort => "too_short",
            Self::TooLong => "too_long",
        }
    }

    /// The reason a stored value stands for; `None` for a value this version
    /// does not know.
    pub fn parse(stored: &str) -> Option<Self> {
        match stored {
            "too_short" => Some(Self::TooShort),
            "too_long" => Some(Self::TooLong),
            _ => None,
        }
    }
}

/// A podcast's limits on the length of its episodes, in seconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct DurationLimits {
    pub min_seconds: Option<u32>,
    pub max_seconds: Option<u32>,
}

impl DurationLimits {
    /// Whether neither side is limited.
    pub fn is_unlimited(&self) -> bool {
        self.min_seconds.is_none() && self.max_seconds.is_none()
    }

    /// Why an episode of `seconds` is out of bounds; `None` when it is within
    /// them. Both bounds are inclusive.
    pub fn verdict(&self, seconds: u32) -> Option<HiddenReason> {
        if self.min_seconds.is_some_and(|min| seconds < min) {
            Some(HiddenReason::TooShort)
        } else if self.max_seconds.is_some_and(|max| seconds > max) {
            Some(HiddenReason::TooLong)
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIVE_MINUTES: u32 = 300;

    #[test]
    fn a_video_shorter_than_the_minimum_is_too_short() {
        let limits = DurationLimits {
            min_seconds: Some(FIVE_MINUTES),
            max_seconds: None,
        };
        assert_eq!(limits.verdict(45), Some(HiddenReason::TooShort));
        assert_eq!(
            limits.verdict(FIVE_MINUTES - 1),
            Some(HiddenReason::TooShort)
        );
    }

    #[test]
    fn the_bounds_themselves_are_within_the_limits() {
        let limits = DurationLimits {
            min_seconds: Some(FIVE_MINUTES),
            max_seconds: Some(3600),
        };
        assert_eq!(limits.verdict(FIVE_MINUTES), None);
        assert_eq!(limits.verdict(3600), None);
    }

    #[test]
    fn a_video_longer_than_the_maximum_is_too_long() {
        let limits = DurationLimits {
            min_seconds: None,
            max_seconds: Some(3600),
        };
        assert_eq!(limits.verdict(3601), Some(HiddenReason::TooLong));
        assert_eq!(limits.verdict(30), None);
    }

    #[test]
    fn without_limits_nothing_is_out_of_bounds() {
        let limits = DurationLimits::default();
        assert!(limits.is_unlimited());
        assert_eq!(limits.verdict(0), None);
        assert_eq!(limits.verdict(u32::MAX), None);
    }

    #[test]
    fn a_reason_survives_being_stored() {
        for reason in [HiddenReason::TooShort, HiddenReason::TooLong] {
            assert_eq!(HiddenReason::parse(reason.as_str()), Some(reason));
        }
        assert_eq!(HiddenReason::parse("from_a_newer_version"), None);
    }
}
