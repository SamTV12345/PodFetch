//! Smart playlists: rules instead of a fixed list, e.g. "everything unheard
//! from podcasts tagged Tech, shorter than 30 minutes". The episodes are
//! picked anew each time the playlist is read.
//!
//! API composition like the timeline: the library turns tags into podcasts,
//! the catalog lists the newest episodes, listening tells which ones the
//! user already started.

use crate::app_state::AppState;
use crate::controllers::podcast_episode_controller::PodcastEpisodeWithHistory;
use crate::history::map_episode_to_dto;
use crate::podcast_episode_dto::PodcastEpisodeDto;
use chrono::{DateTime, Duration, NaiveDateTime, Utc};
use common_infrastructure::error::CustomError;
use podfetch_catalog::domain::podcast_episode::{
    EpisodeFilter, PodcastEpisode, PodcastEpisodeRepository,
};
use podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository;
use podfetch_identity::api::Principal;
use podfetch_listening::domain::episode::{EpisodeRepository, Listener};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use utoipa::ToSchema;
use uuid::Uuid;

/// Episodes a smart playlist holds unless its rules say otherwise.
pub const DEFAULT_LIMIT: u32 = 50;
pub const MAX_LIMIT: u32 = 500;
/// How many episodes are looked at, at most, to fill a playlist.
const SCAN_LIMIT: usize = 20_000;
const BATCH: i64 = 500;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum SmartPlaylistSort {
    #[default]
    Newest,
    Oldest,
    Shortest,
    Longest,
}

/// What goes into a smart playlist. Every rule left out matches all.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SmartPlaylistRules {
    /// Only these podcasts (ids).
    #[serde(default)]
    pub podcast_ids: Vec<String>,
    /// Only podcasts with one of these tags (ids); combined with
    /// `podcastIds`, either one is enough.
    #[serde(default)]
    pub tag_ids: Vec<String>,
    /// Leave out episodes the user started or finished.
    #[serde(default)]
    pub unplayed_only: bool,
    /// Only episodes downloaded to the server.
    #[serde(default)]
    pub downloaded_only: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_minutes: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_minutes: Option<u32>,
    /// Only episodes published in the last this many days.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub published_within_days: Option<u32>,
    #[serde(default)]
    pub sort: SmartPlaylistSort,
    /// How many episodes at most (default 50, at most 500).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
}

impl SmartPlaylistRules {
    pub fn limit(&self) -> usize {
        self.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT) as usize
    }

    /// Whether an episode passes the rules that need no other context.
    /// `published` is `None` for a date that can't be read; such episodes
    /// fail a `published_within_days` rule.
    pub fn accepts(
        &self,
        duration_seconds: i32,
        published: Option<NaiveDateTime>,
        now: NaiveDateTime,
    ) -> bool {
        let minutes = f64::from(duration_seconds.max(0)) / 60.0;
        if let Some(min) = self.min_minutes
            && minutes < f64::from(min)
        {
            return false;
        }
        // An unknown length (0) can't be "shorter than": leave it out.
        if let Some(max) = self.max_minutes
            && (duration_seconds <= 0 || minutes > f64::from(max))
        {
            return false;
        }
        if let Some(days) = self.published_within_days {
            let cutoff = now - Duration::days(i64::from(days));
            return published.is_some_and(|published| published >= cutoff);
        }
        true
    }
}

/// Reads the dates feeds use (RFC 3339, RFC 2822, or without a zone).
pub fn parse_published(date: &str) -> Option<NaiveDateTime> {
    DateTime::parse_from_rfc3339(date)
        .or_else(|_| DateTime::parse_from_rfc2822(date))
        .map(|date| date.naive_utc())
        .ok()
        .or_else(|| NaiveDateTime::parse_from_str(date, "%Y-%m-%dT%H:%M:%S").ok())
        .or_else(|| NaiveDateTime::parse_from_str(date, "%Y-%m-%d %H:%M:%S").ok())
}

/// Orders and cuts the matching episodes as the rules say.
pub fn arrange(
    mut episodes: Vec<PodcastEpisode>,
    rules: &SmartPlaylistRules,
) -> Vec<PodcastEpisode> {
    // The catalog hands them out newest first.
    match rules.sort {
        SmartPlaylistSort::Newest => {}
        SmartPlaylistSort::Oldest => episodes.reverse(),
        SmartPlaylistSort::Shortest => episodes.sort_by_key(|episode| episode.total_time),
        SmartPlaylistSort::Longest => {
            episodes.sort_by_key(|episode| std::cmp::Reverse(episode.total_time));
        }
    }
    episodes.truncate(rules.limit());
    episodes
}

/// The podcasts the rules allow, or `None` for all.
fn allowed_podcasts(
    state: &AppState,
    user_id: Uuid,
    rules: &SmartPlaylistRules,
) -> Result<Option<Vec<Uuid>>, CustomError> {
    if rules.podcast_ids.is_empty() && rules.tag_ids.is_empty() {
        return Ok(None);
    }
    let mut allowed: HashSet<Uuid> = rules
        .podcast_ids
        .iter()
        .filter_map(|id| Uuid::parse_str(id).ok())
        .collect();
    if !rules.tag_ids.is_empty() {
        let all: Vec<Uuid> = state
            .podcasts
            .get_all_podcasts_raw()?
            .iter()
            .filter_map(|podcast| Uuid::parse_str(&podcast.id).ok())
            .collect();
        let wanted: HashSet<&str> = rules.tag_ids.iter().map(String::as_str).collect();
        for (podcast, tags) in state.tag_service.get_tags_of_podcasts(&all, user_id)? {
            if tags.iter().any(|tag| wanted.contains(tag.id.as_str())) {
                allowed.insert(podcast);
            }
        }
    }
    Ok(Some(allowed.into_iter().collect()))
}

/// The episodes of a smart playlist right now, with the user's progress.
pub fn smart_playlist_items(
    state: &AppState,
    user: &Principal,
    api_key: Option<&str>,
    rules: &SmartPlaylistRules,
) -> Result<Vec<PodcastEpisodeWithHistory>, CustomError> {
    let user_id: Uuid = user.id.into();
    let podcast_ids = allowed_podcasts(state, user_id, rules)?;
    if podcast_ids.as_ref().is_some_and(Vec::is_empty) {
        return Ok(Vec::new());
    }
    let filter = EpisodeFilter {
        podcast_ids,
        episode_ids: None,
    };
    let catalog = DieselPodcastEpisodeRepository::new(state.database.clone());
    let actions = podfetch_listening::persistence::episode::DieselEpisodeRepository::new(
        state.database.clone(),
    );
    let listener = Listener::new(user.id.as_uuid(), user.username.clone());
    let heard: HashSet<String> = if rules.unplayed_only {
        actions
            .guids_with_actions(&listener)
            .map_err(CustomError::from)?
            .into_iter()
            .collect()
    } else {
        HashSet::new()
    };

    let now = Utc::now().naive_utc();
    let cutoff = rules
        .published_within_days
        .map(|days| now - Duration::days(i64::from(days)));
    // Newest first lets "newest" stop as soon as the playlist is full; the
    // other orders need every match (up to the scan limit).
    let enough = match rules.sort {
        SmartPlaylistSort::Newest => rules.limit(),
        _ => usize::MAX,
    };
    let mut matching: Vec<PodcastEpisode> = Vec::new();
    let mut cursor: Option<String> = None;
    let mut scanned = 0;
    'scan: loop {
        let batch = catalog
            .find_newest(&filter, cursor.as_deref(), BATCH)
            .map_err(CustomError::from)?;
        let exhausted = batch.len() < BATCH as usize;
        cursor = batch
            .last()
            .map(|episode| episode.date_of_recording.clone());
        for episode in batch {
            scanned += 1;
            let published = parse_published(&episode.date_of_recording);
            // Older than the cutoff: everything after is older still.
            if let (Some(cutoff), Some(published)) = (cutoff, published)
                && published < cutoff
            {
                break 'scan;
            }
            if heard.contains(&episode.guid) || !rules.accepts(episode.total_time, published, now) {
                continue;
            }
            matching.push(episode);
            if matching.len() >= enough && !rules.downloaded_only {
                break 'scan;
            }
        }
        if exhausted || scanned >= SCAN_LIMIT {
            break;
        }
    }

    if rules.downloaded_only {
        let downloaded: HashSet<Uuid> = state
            .episodes
            .with_files(matching.clone())?
            .iter()
            .filter(|episode| episode.is_downloaded())
            .map(crate::episodes::PodcastEpisodeEntity::uuid)
            .collect();
        matching.retain(|episode| downloaded.contains(&episode.id));
    }
    // Files, for the episodes' URLs; in the playlist's order.
    let picked = state.episodes.with_files(arrange(matching, rules))?;

    let guids: Vec<String> = picked.iter().map(|episode| episode.guid.clone()).collect();
    let mut progress: HashMap<String, _> = actions
        .find_latest_by_guids(&listener, &guids)
        .map_err(CustomError::from)?
        .into_iter()
        .filter_map(|action| Some((action.guid.clone()?, action)))
        .collect();

    Ok(picked
        .into_iter()
        .map(|episode| {
            let history = progress.remove(&episode.guid);
            PodcastEpisodeWithHistory {
                podcast_episode: PodcastEpisodeDto::from_episode_with_user(
                    &state.urls,
                    episode,
                    api_key,
                    None,
                    "",
                ),
                podcast_history_item: history.as_ref().map(map_episode_to_dto),
            }
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(date: &str) -> NaiveDateTime {
        parse_published(date).unwrap()
    }

    fn episode(id: u128, minutes: i32) -> PodcastEpisode {
        PodcastEpisode {
            id: Uuid::from_u128(id),
            legacy_id: None,
            podcast_id: Uuid::nil(),
            episode_id: format!("e{id}"),
            name: format!("Episode {id}"),
            url: String::new(),
            date_of_recording: String::new(),
            image_url: String::new(),
            total_time: minutes * 60,
            description: String::new(),
            guid: format!("g{id}"),
            episode_numbering_processed: false,
            youtube_video_id: None,
            media_type: None,
            hidden_reason: None,
        }
    }

    #[test]
    fn reads_the_dates_feeds_use() {
        assert_eq!(at("2026-12-01T08:00:00Z"), at("2026-12-01T09:00:00+01:00"));
        assert_eq!(
            at("Tue, 01 Dec 2026 08:00:00 GMT"),
            at("2026-12-01T08:00:00Z")
        );
        assert!(parse_published("2026-12-01T08:00:00").is_some());
        assert!(parse_published("yesterday").is_none());
    }

    #[test]
    fn shorter_than_leaves_out_long_and_unknown_lengths() {
        let rules = SmartPlaylistRules {
            max_minutes: Some(30),
            ..Default::default()
        };
        let now = at("2026-12-10T12:00:00Z");
        assert!(rules.accepts(29 * 60, None, now));
        assert!(rules.accepts(30 * 60, None, now));
        assert!(!rules.accepts(31 * 60, None, now));
        assert!(!rules.accepts(0, None, now));

        let longer = SmartPlaylistRules {
            min_minutes: Some(60),
            ..Default::default()
        };
        assert!(!longer.accepts(59 * 60, None, now));
        assert!(longer.accepts(90 * 60, None, now));
    }

    #[test]
    fn published_within_needs_a_recent_readable_date() {
        let rules = SmartPlaylistRules {
            published_within_days: Some(7),
            ..Default::default()
        };
        let now = at("2026-12-10T12:00:00Z");
        assert!(rules.accepts(600, Some(at("2026-12-05T00:00:00Z")), now));
        assert!(!rules.accepts(600, Some(at("2026-11-30T00:00:00Z")), now));
        assert!(!rules.accepts(600, None, now));
    }

    #[test]
    fn arranges_by_the_chosen_order_and_limit() {
        let newest_first = vec![episode(1, 40), episode(2, 10), episode(3, 25)];
        let ids = |rules: SmartPlaylistRules| -> Vec<u128> {
            arrange(newest_first.clone(), &rules)
                .iter()
                .map(|episode| episode.id.as_u128())
                .collect()
        };
        assert_eq!(ids(SmartPlaylistRules::default()), vec![1, 2, 3]);
        let sorted = |sort| SmartPlaylistRules {
            sort,
            ..Default::default()
        };
        assert_eq!(ids(sorted(SmartPlaylistSort::Oldest)), vec![3, 2, 1]);
        assert_eq!(ids(sorted(SmartPlaylistSort::Shortest)), vec![2, 3, 1]);
        assert_eq!(ids(sorted(SmartPlaylistSort::Longest)), vec![1, 3, 2]);
        assert_eq!(
            ids(SmartPlaylistRules {
                limit: Some(2),
                ..Default::default()
            }),
            vec![1, 2]
        );
    }

    #[test]
    fn limits_stay_in_range_and_rules_read_from_json() {
        let rules: SmartPlaylistRules = serde_json::from_str(
            r#"{"tagIds":["tech"],"unplayedOnly":true,"maxMinutes":30,"limit":100000}"#,
        )
        .unwrap();
        assert_eq!(rules.tag_ids, vec!["tech"]);
        assert!(rules.unplayed_only);
        assert_eq!(rules.sort, SmartPlaylistSort::Newest);
        assert_eq!(rules.limit(), MAX_LIMIT as usize);
    }
}
