//! Checks each podcast's feed when its interval is up: its own interval when
//! its settings set one, else the instance-wide one from the settings, else
//! `POLLING_INTERVAL`.

use crate::feeds::FeedPipeline;
use crate::media::PodcastSettingsRepo;
use crate::services::podcast::service::PodcastService;
use crate::services::settings::service::SettingsService;
use chrono::{Duration, NaiveDateTime};
use common_infrastructure::error::CustomError;
use podfetch_domain::podcast_settings::PodcastSetting;
use podfetch_events::EventBus;
use std::sync::Arc;
use uuid::Uuid;

/// The minutes between checks of one podcast: its own when it has one, else
/// the instance's, else the default. At least one minute. Unlike the other
/// podcast settings it applies without "Activated": choosing an interval for
/// a podcast is reason enough.
pub fn interval_minutes(own: Option<&PodcastSetting>, instance: Option<i32>, default: u32) -> i64 {
    own.and_then(|settings| settings.polling_interval)
        .or(instance)
        .map_or(i64::from(default), i64::from)
        .max(1)
}

pub struct Polling {
    pub podcasts: Arc<PodcastService>,
    pub feeds: Arc<FeedPipeline>,
    pub settings: Arc<SettingsService>,
    pub podcast_settings: PodcastSettingsRepo,
    pub bus: Arc<EventBus>,
    /// `POLLING_INTERVAL`, in minutes.
    pub default_interval: u32,
}

impl Polling {
    /// Refreshes every podcast that is due at `now`; returns how many. Does
    /// nothing while auto-update is off for the instance and skips podcasts
    /// switched off on their page.
    pub fn run_due(&self, now: NaiveDateTime) -> Result<usize, CustomError> {
        let Some(settings) = self.settings.get_settings()? else {
            return Ok(0);
        };
        if !settings.auto_update {
            return Ok(0);
        }
        let mut refreshed = 0;
        for podcast in self.podcasts.get_all_podcasts_raw()? {
            if !podcast.active {
                continue;
            }
            let own = Uuid::parse_str(&podcast.id)
                .ok()
                .map(|id| self.podcast_settings.get_settings(id))
                .transpose()?
                .flatten();
            let interval = interval_minutes(
                own.as_ref(),
                settings.polling_interval,
                self.default_interval,
            );
            if !self
                .feeds
                .checks()
                .take_if_due(&podcast.id, Duration::minutes(interval), now)?
            {
                continue;
            }
            tracing::info!(
                "Checking the feed of {} (every {interval} min)",
                podcast.name
            );
            match self.feeds.refresh_episodes(&podcast) {
                Ok(_) => {
                    PodcastService::announce_refreshed(&podcast, &self.bus);
                    refreshed += 1;
                }
                Err(e) => tracing::error!(
                    "Could not insert new podcast episodes for podcast: {} with cause {e}",
                    podcast.name
                ),
            }
        }
        Ok(refreshed)
    }
}

#[cfg(test)]
mod tests {
    use super::interval_minutes;
    use podfetch_domain::podcast_settings::PodcastSetting;

    fn own(activated: bool, polling_interval: Option<i32>) -> PodcastSetting {
        PodcastSetting {
            activated,
            polling_interval,
            ..PodcastSetting::default()
        }
    }

    #[test]
    fn a_podcast_uses_its_own_interval_then_the_instances_then_the_default() {
        assert_eq!(
            interval_minutes(Some(&own(true, Some(15))), Some(60), 300),
            15
        );
        assert_eq!(interval_minutes(Some(&own(true, None)), Some(60), 300), 60);
        assert_eq!(interval_minutes(None, Some(60), 300), 60);
        assert_eq!(interval_minutes(None, None, 300), 300);
    }

    #[test]
    fn settings_that_are_not_in_use_dont_count() {
        assert_eq!(
            interval_minutes(Some(&own(false, Some(15))), None, 300),
            300
        );
    }

    #[test]
    fn never_less_than_a_minute() {
        assert_eq!(interval_minutes(None, Some(0), 300), 1);
        assert_eq!(interval_minutes(None, Some(-5), 300), 1);
    }

    #[tokio::test]
    async fn a_feed_is_due_once_per_interval_and_one_server_takes_it() {
        use crate::test_support::tests::{app_state, handle_test_startup};
        use chrono::{Duration, NaiveDate};

        let _server = handle_test_startup().await;
        let state = app_state();
        let podcast = state
            .podcasts
            .add_podcast_to_database(
                "checks",
                "dir-checks",
                "https://example.com/checks.xml",
                "http://localhost:8080/ui/default.jpg",
                "checks",
            )
            .unwrap();
        let checks = state.feeds.checks();
        let hour = Duration::minutes(60);
        let start = NaiveDate::from_ymd_opt(2026, 12, 11)
            .unwrap()
            .and_hms_opt(8, 0, 0)
            .unwrap();

        // Never checked: due, and then taken.
        assert!(checks.take_if_due(&podcast.id, hour, start).unwrap());
        assert!(!checks.take_if_due(&podcast.id, hour, start).unwrap());
        assert!(
            !checks
                .take_if_due(&podcast.id, hour, start + Duration::minutes(59))
                .unwrap()
        );
        assert!(checks.take_if_due(&podcast.id, hour, start + hour).unwrap());
        assert_eq!(
            checks.last_checked(&podcast.id).unwrap(),
            Some(start + hour)
        );

        // A manual refresh starts the interval again.
        checks
            .record(&podcast.id, start + Duration::minutes(90))
            .unwrap();
        assert!(
            !checks
                .take_if_due(&podcast.id, hour, start + Duration::minutes(120))
                .unwrap()
        );
        assert!(
            checks
                .take_if_due(&podcast.id, hour, start + Duration::minutes(150))
                .unwrap()
        );
    }
}
