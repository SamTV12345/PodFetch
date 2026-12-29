use crate::episodes::PodcastEpisodeEntity as PodcastEpisode;
use crate::history::EpisodeDto;
use crate::history::map_episode_to_dto;
use crate::podcast::PodcastDto;
use crate::podcast::map_podcast_to_dto;
use crate::podcast_episode_dto::PodcastEpisodeDto;
use crate::watchtime::{
    PodcastWatchedEpisodeModelWithPodcastEpisode, PodcastWatchedPostModel,
    WatchtimeApplicationService,
};
use chrono::{NaiveDateTime, Utc};
use common_infrastructure::db::DBType;
use common_infrastructure::error::CustomError;
use diesel::QueryResult;
use podfetch_catalog::persistence::podcast::PodcastEntity as Podcast;
use podfetch_events::{EventBus, EventBusError};
use podfetch_identity::api::Principal;
use podfetch_identity::persistence::adapters::UserAdminRepositoryImpl;
use podfetch_library::domain::favorite_podcast_episode::FavoritePodcastEpisode;
use podfetch_listening::domain::episode::Episode;
use podfetch_listening::domain::episode::{
    EpisodeRepository, LastPlayedPage, Listener, NewEpisode, is_finished,
};
use podfetch_listening::domain::listening_event::NewListeningEvent;
use podfetch_listening::events::EpisodesFinished;
use podfetch_listening::persistence::episode::{
    DieselEpisodeRepository, create_on, update_position_on, update_progress_on,
};
use std::sync::Arc;

use common_infrastructure::error::CustomErrorInner;
use common_infrastructure::error::ErrorSeverity::{self, Warning};
use common_infrastructure::runtime::DEFAULT_DEVICE;
use uuid::Uuid;

#[derive(Clone)]
pub struct WatchtimeUseCase {
    episodes: std::sync::Arc<crate::episodes::Episodes>,
    podcasts: std::sync::Arc<crate::services::podcast::service::PodcastService>,
    actions: Arc<DieselEpisodeRepository>,
    listening_events: Arc<podfetch_listening::services::listening_event::ListeningEventService>,
    identity: Arc<podfetch_identity::api::Identity>,
    urls: crate::url_rewriting::UrlConfig,
    events: Arc<EventBus>,
}

const LISTENING_DELTA_GRACE_SECONDS: i64 = 15;

fn map_event_error(error: EventBusError) -> CustomError {
    tracing::error!("Could not store the progress: {error}");
    CustomErrorInner::Unknown(ErrorSeverity::Error).into()
}

impl WatchtimeUseCase {
    pub fn new(
        episodes: std::sync::Arc<crate::episodes::Episodes>,
        podcasts: std::sync::Arc<crate::services::podcast::service::PodcastService>,
        database: common_infrastructure::db::Database,
        urls: crate::url_rewriting::UrlConfig,
        events: Arc<EventBus>,
    ) -> Self {
        Self {
            urls,
            events,
            episodes,
            podcasts,
            actions: Arc::new(DieselEpisodeRepository::new(database.clone())),
            identity: Arc::new(podfetch_identity::api::Identity::new(Arc::new(
                UserAdminRepositoryImpl::new(database.clone()),
            ))),
            listening_events: Arc::new(
                podfetch_listening::services::listening_event::ListeningEventService::new(
                    Arc::new(
                        podfetch_listening::persistence::ListeningEventRepositoryImpl::new(
                            database,
                        ),
                    ),
                ),
            ),
        }
    }

    fn get_user_id_by_username(&self, username: &str) -> Result<Uuid, CustomError> {
        self.listener(username).map(|listener| listener.id)
    }

    /// The listener behind a username (gPodder clients and the CLI speak in
    /// usernames, the listening context stores user ids).
    pub fn listener(&self, username: &str) -> Result<Listener, CustomError> {
        use podfetch_identity::api::IdentityApi;
        self.identity
            .principal_by_username(username)?
            .map(|principal| Listener::new(principal.id.as_uuid(), principal.username))
            .ok_or_else(|| CustomErrorInner::NotFound(Warning).into())
    }

    /// Runs `write` and, with `finished`, publishes in the same transaction
    /// that the user finished those episodes.
    fn store_progress<T>(
        &self,
        finished: Option<EpisodesFinished>,
        write: impl FnOnce(&mut DBType) -> QueryResult<T>,
    ) -> Result<T, CustomError> {
        self.events
            .transaction(|tx| -> Result<T, EventBusError> {
                let stored = write(tx.conn())?;
                if let Some(event) = finished {
                    tx.publish(&event)?;
                }
                Ok(stored)
            })
            .map_err(map_event_error)
    }

    fn listener_of(action: &podfetch_listening::domain::episode::Episode) -> Listener {
        Listener::new(action.user_id, action.username.clone())
    }

    /// Parse a stored podfetch id (entity rows carry the canonical UUID as a
    /// `String`) into a `Uuid`.
    fn parse_id(id: &str) -> Result<Uuid, CustomError> {
        Uuid::parse_str(id).map_err(|_| CustomErrorInner::NotFound(Warning).into())
    }

    pub fn insert_episode(
        &self,
        episode: podfetch_listening::domain::episode::Episode,
    ) -> Result<Episode, CustomError> {
        self.actions.insert_episode(&episode).map_err(Into::into)
    }

    /// Insert or update an episode action with GUID-based fallback matching.
    ///
    /// When a client (e.g. AntennaPod) uses a local RSS feed, the episode/podcast URLs
    /// won't match the original URLs stored by PodFetch. If a GUID is present, we first
    /// check for an existing action with the same GUID and update it instead of creating
    /// a duplicate entry.
    ///
    /// Every new `play` action is additionally recorded as a listening event so
    /// that listening done in GPodder clients shows up on the statistics page.
    pub fn upsert_episode_by_guid(
        &self,
        episode: podfetch_listening::domain::episode::Episode,
    ) -> Result<Episode, CustomError> {
        let repo = &self.actions;

        if let Some(ref guid) = episode.guid
            && let Some(existing) = repo
                .find_latest_by_guid(&Self::listener_of(&episode), guid)
                .map_err(CustomError::from)?
        {
            let is_duplicate =
                existing.timestamp == episode.timestamp && existing.position == episode.position;
            if !is_duplicate {
                self.record_gpodder_listening_event(&episode, Some(&existing));
            }
            // The stored action may be a `download`: a play turns it into one.
            if let Some(position) = episode.position {
                if episode.action.eq_ignore_ascii_case("play") {
                    let total = episode.total.filter(|total| *total > 0);
                    let finished = self.finished_by_client(&episode, Some(&existing))?;
                    self.store_progress(finished, |conn| {
                        update_progress_on(conn, existing.id, position, total, episode.timestamp)
                    })?;
                } else {
                    repo.update_position(existing.id, position, episode.timestamp)
                        .map_err(CustomError::from)?;
                }
            }
            return repo
                .find_latest_by_guid(&Self::listener_of(&episode), guid)
                .map_err(CustomError::from)?
                .ok_or_else(|| {
                    CustomErrorInner::Conflict(
                        "The episode action vanished while it was updated".to_string(),
                        Warning,
                    )
                    .into()
                });
        }

        if let Some(existing) = repo
            .find_duplicate_action(&episode)
            .map_err(CustomError::from)?
        {
            return Ok(existing);
        }

        let finished = self.finished_by_client(&episode, None)?;
        let inserted = self.store_progress(finished, |conn| {
            create_on(conn, NewEpisode::from(episode.clone()))
        })?;
        self.record_gpodder_listening_event(&episode, None);
        Ok(inserted)
    }

    /// The event for an uploaded `play` that brings a catalog episode to its end.
    fn finished_by_client(
        &self,
        action: &Episode,
        previous: Option<&Episode>,
    ) -> Result<Option<EpisodesFinished>, CustomError> {
        let total = action
            .total
            .filter(|total| *total > 0)
            .or(previous.and_then(|previous| previous.total));
        if !action.action.eq_ignore_ascii_case("play")
            || !comes_to_the_end(previous, action.position.unwrap_or(0), total.unwrap_or(0))
        {
            return Ok(None);
        }
        let Some(episode) = self.find_podcast_episode_for_action(action)? else {
            return Ok(None);
        };
        Ok(Some(EpisodesFinished {
            user_id: action.user_id,
            episode_ids: vec![Self::parse_id(&episode.id)?],
        }))
    }

    /// Create a listening event for a `play` action uploaded by a GPodder client.
    ///
    /// Failures are logged and swallowed: a missing statistics entry must never
    /// make the client's sync request fail.
    fn record_gpodder_listening_event(
        &self,
        action: &podfetch_listening::domain::episode::Episode,
        previous: Option<&podfetch_listening::domain::episode::Episode>,
    ) {
        if let Err(err) = self.try_record_gpodder_listening_event(action, previous) {
            tracing::warn!(
                "Could not record listening event for GPodder action of {}: {err:?}",
                action.username
            );
        }
    }

    fn try_record_gpodder_listening_event(
        &self,
        action: &podfetch_listening::domain::episode::Episode,
        previous: Option<&podfetch_listening::domain::episode::Episode>,
    ) -> Result<(), CustomError> {
        if !action.action.eq_ignore_ascii_case("play") {
            return Ok(());
        }
        let Some(position) = action.position else {
            return Ok(());
        };
        let delta = Self::calculate_gpodder_delta(
            action.started,
            previous.and_then(|p| p.position),
            position,
            action.total,
        );
        if delta <= 0 {
            return Ok(());
        }

        let Some(podcast_episode) = self.find_podcast_episode_for_action(action)? else {
            return Ok(());
        };
        let user_id = self.get_user_id_by_username(&action.username)?;

        self.listening_events.create(NewListeningEvent {
            user_id,
            device: action.device.clone(),
            podcast_episode_id: podcast_episode.episode_id.clone(),
            podcast_id: Self::parse_id(&podcast_episode.podcast_id)?,
            podcast_episode_db_id: Self::parse_id(&podcast_episode.id)?,
            delta_seconds: delta,
            start_position: position.saturating_sub(delta),
            end_position: position,
            listened_at: action.timestamp,
        })?;
        Ok(())
    }

    fn find_podcast_episode_for_action(
        &self,
        action: &podfetch_listening::domain::episode::Episode,
    ) -> Result<Option<PodcastEpisode>, CustomError> {
        if let Some(guid) = action.guid.as_deref().filter(|g| !g.is_empty())
            && let Some(found) = self.episodes.get_podcast_episode_by_guid(guid)?
        {
            return Ok(Some(found));
        }
        self.episodes
            .get_podcast_episode_by_url(&action.episode, None)
    }

    /// Seconds listened for a GPodder `play` action.
    ///
    /// A play action describes one playback session from `started` to
    /// `position`. Clients that omit `started` are measured against the last
    /// known position of the episode instead.
    fn calculate_gpodder_delta(
        started: Option<i32>,
        previous_position: Option<i32>,
        position: i32,
        total: Option<i32>,
    ) -> i32 {
        let Some(from) = started.filter(|s| *s >= 0).or(previous_position) else {
            return 0;
        };
        let delta = position.saturating_sub(from).max(0);
        match total {
            Some(total) if total > 0 => delta.min(total),
            _ => delta,
        }
    }

    pub fn get_actions_by_username(
        &self,
        username: &str,
        since_date: Option<NaiveDateTime>,
        opt_device: Option<String>,
        _opt_aggregate: Option<String>,
        opt_podcast: Option<String>,
    ) -> Result<Vec<Episode>, CustomError> {
        self.actions
            .find_actions(
                &self.listener(username)?,
                since_date,
                opt_device.as_deref(),
                opt_podcast.as_deref(),
                Some(DEFAULT_DEVICE),
            )
            .map(|rows| rows.into_iter().collect())
            .map_err(Into::into)
    }

    pub fn get_watchtime(
        &self,
        episode_id: &str,
        username: &str,
    ) -> Result<Option<Episode>, CustomError> {
        let Some(podcast_episode) = self.episodes.get_podcast_episode_by_id(episode_id)? else {
            return Ok(None);
        };
        let Ok(listener) = self.listener(username) else {
            return Ok(None);
        };
        self.actions
            .find_latest_by_guid(&listener, &podcast_episode.guid)
            .map_err(Into::into)
    }

    /// Episodes the user played last, newest first, with their podcast. Fewer
    /// than `page.limit` means that there are no more.
    pub fn get_last_watched_episodes(
        &self,
        user: &Principal,
        mut page: LastPlayedPage,
    ) -> Result<Vec<(PodcastEpisode, Episode, Podcast)>, CustomError> {
        let listener = Listener::new(user.id.as_uuid(), user.username.clone());
        let limit = usize::try_from(page.limit).unwrap_or(0);
        let mut items = Vec::new();
        // Actions can drop out below, so one read does not always fill a page.
        while items.len() < limit {
            let played = self
                .actions
                .find_last_played(&listener, &page)
                .map_err(CustomError::from)?;
            let exhausted = played.len() < limit;
            page.before = played.last().map(|action| action.timestamp);
            items.extend(
                self.with_catalog(played)?
                    .into_iter()
                    .filter(|(episode, action, _)| {
                        !page.in_progress || is_in_progress(action, episode)
                    }),
            );
            if exhausted {
                break;
            }
        }
        // Paging goes on by timestamp: never cut between two equal ones.
        if let Some((_, last, _)) = limit.checked_sub(1).and_then(|n| items.get(n)) {
            let last = last.timestamp;
            items.retain(|(_, action, _)| action.timestamp >= last);
        }
        Ok(items)
    }

    /// API composition: the actions come from listening, episode and podcast
    /// from the catalog; actions without a known episode are left out.
    fn with_catalog(
        &self,
        played: Vec<Episode>,
    ) -> Result<Vec<(PodcastEpisode, Episode, Podcast)>, CustomError> {
        use std::collections::HashMap;

        let guids: Vec<String> = played.iter().filter_map(|a| a.guid.clone()).collect();
        let episodes: HashMap<String, PodcastEpisode> = self
            .episodes
            .get_podcast_episodes_by_guids(&guids)?
            .into_iter()
            .map(|episode| (episode.guid.clone(), episode))
            .collect();
        let podcast_ids: Vec<Uuid> = episodes
            .values()
            .filter_map(|episode| Uuid::parse_str(&episode.podcast_id).ok())
            .collect();
        let podcasts: HashMap<String, Podcast> = self
            .podcasts
            .get_podcasts_by_ids(&podcast_ids)?
            .into_iter()
            .map(|podcast| (podcast.id.clone(), podcast))
            .collect();
        Ok(played
            .into_iter()
            .filter_map(|action| {
                let episode = episodes.get(action.guid.as_ref()?)?.clone();
                let podcast = podcasts.get(&episode.podcast_id)?.clone();
                Some((episode, action, podcast))
            })
            .collect())
    }

    pub fn delete_watchtime(&self, podcast_id: Uuid) -> Result<(), CustomError> {
        self.listening_events.delete_by_podcast_id(podcast_id)?;
        let podcast = self.podcasts.get_podcast(podcast_id)?;
        self.actions
            .delete_by_podcast_feed(&podcast.rssfeed)
            .map(|_| ())
            .map_err(Into::into)
    }

    pub fn log_watchtime(
        &self,
        podcast_episode_id: &str,
        watch_time: i32,
        username: String,
    ) -> Result<(), CustomError> {
        let found_episode = self
            .episodes
            .get_podcast_episode_by_id(podcast_episode_id)?;

        let Some(found_episode) = found_episode else {
            return Err(CustomErrorInner::NotFound(Warning).into());
        };

        let podcast_uuid = Self::parse_id(&found_episode.podcast_id)?;
        let podcast = self.podcasts.get_podcast(podcast_uuid)?;

        let now = Utc::now().naive_utc();
        let user_id = self.get_user_id_by_username(&username)?;

        let episode_db_id = Self::parse_id(&found_episode.id)?;
        let existing = self.get_watchlog_by_device_and_episode(
            &username,
            &found_episode.guid,
            DEFAULT_DEVICE,
        )?;
        let total = existing
            .as_ref()
            .and_then(|existing| existing.total)
            .filter(|total| *total > 0)
            .unwrap_or(found_episode.total_time);
        let finished =
            comes_to_the_end(existing.as_ref(), watch_time, total).then(|| EpisodesFinished {
                user_id,
                episode_ids: vec![episode_db_id],
            });

        match existing {
            Some(episode) => {
                let listened_delta_seconds = Self::calculate_listened_delta(
                    episode.position,
                    Some(episode.timestamp),
                    watch_time,
                    now,
                );
                if listened_delta_seconds > 0 {
                    self.listening_events.create(NewListeningEvent {
                        user_id,
                        device: DEFAULT_DEVICE.to_string(),
                        podcast_episode_id: found_episode.episode_id.clone(),
                        podcast_id: podcast_uuid,
                        podcast_episode_db_id: episode_db_id,
                        delta_seconds: listened_delta_seconds,
                        start_position: watch_time.saturating_sub(listened_delta_seconds),
                        end_position: watch_time,
                        listened_at: now,
                    })?;
                }

                self.store_progress(finished, |conn| {
                    update_position_on(conn, episode.id, watch_time, now)
                })?;
            }
            None => {
                let action = NewEpisode {
                    listener: Listener::new(user_id, username),
                    device: DEFAULT_DEVICE.to_string(),
                    podcast: podcast.rssfeed,
                    episode: found_episode.url,
                    timestamp: now,
                    guid: Some(found_episode.guid),
                    action: "play".to_string(),
                    started: Some(watch_time),
                    position: Some(watch_time),
                    total: Some(found_episode.total_time),
                };
                self.store_progress(finished, |conn| create_on(conn, action))?;
            }
        }

        Ok(())
    }

    /// Mark every episode of a podcast as played (`position == total`) or
    /// unplayed (`position = 0`) for the user. The actions are recorded for
    /// the web device, so GPodder clients pick them up on their next sync.
    /// No listening events are created - nothing was actually listened to.
    pub fn set_podcast_episodes_played(
        &self,
        podcast_id: Uuid,
        username: &str,
        played: bool,
    ) -> Result<usize, CustomError> {
        let podcast = self.podcasts.get_podcast(podcast_id)?;
        let episodes = self.episodes.get_episodes_by_podcast_id(podcast_id)?;
        let now = Utc::now().naive_utc();
        let listener = self.listener(username)?;
        let mut changed = 0;

        for (index, episode) in episodes.iter().enumerate() {
            // Episode actions are unique per (user, device, podcast, episode
            // URL, timestamp); feeds that reuse an enclosure URL would collide
            // with one shared timestamp.
            let at = now + chrono::Duration::microseconds(index as i64);
            if self.set_played(&podcast, episode, &listener, played, at, None)? {
                changed += 1;
            }
        }
        if played && !episodes.is_empty() {
            // One event for the whole podcast. It names every episode, changed
            // or not, so a second try makes up for one that failed half-way.
            let episode_ids = episodes
                .iter()
                .map(|episode| Self::parse_id(&episode.id))
                .collect::<Result<_, _>>()?;
            self.events
                .publish(&EpisodesFinished {
                    user_id: listener.id,
                    episode_ids,
                })
                .map_err(map_event_error)?;
        }
        Ok(changed)
    }

    /// Mark one episode (by its feed episode id, like the other watchtime
    /// endpoints) as played or unplayed for the user (#2439). Returns whether
    /// its state changed. Like marking a whole podcast, this records no
    /// listening time.
    pub fn set_episode_played(
        &self,
        podcast_episode_id: &str,
        username: &str,
        played: bool,
    ) -> Result<bool, CustomError> {
        let episode = self
            .episodes
            .get_podcast_episode_by_id(podcast_episode_id)?
            .ok_or_else(|| CustomError::from(CustomErrorInner::NotFound(Warning)))?;
        let podcast = self
            .podcasts
            .get_podcast(Self::parse_id(&episode.podcast_id)?)?;
        let listener = self.listener(username)?;
        let finished = if played {
            Some(EpisodesFinished {
                user_id: listener.id,
                episode_ids: vec![Self::parse_id(&episode.id)?],
            })
        } else {
            None
        };
        let now = Utc::now().naive_utc();
        self.set_played(&podcast, &episode, &listener, played, now, finished)
    }

    fn set_played(
        &self,
        podcast: &Podcast,
        episode: &PodcastEpisode,
        listener: &Listener,
        played: bool,
        at: NaiveDateTime,
        finished: Option<EpisodesFinished>,
    ) -> Result<bool, CustomError> {
        let total = episode.total_time.max(0);
        // position 0 is how "unplayed" is stored, and heard-filters skip it. That's way it is necessary to say max 1
        let position = if played { total.max(1) } else { 0 };
        match self.get_watchlog_by_device_and_episode(
            &listener.username,
            &episode.guid,
            DEFAULT_DEVICE,
        )? {
            Some(existing) => {
                if existing.position == Some(position) && existing.total == Some(total) {
                    return Ok(false);
                }
                self.store_progress(finished, |conn| {
                    update_progress_on(conn, existing.id, position, Some(total), at)
                })?;
            }
            None => {
                // Never started on this device: nothing to reset unless
                // another device has progress.
                if !played
                    && self
                        .actions
                        .find_latest_by_guid(listener, &episode.guid)
                        .map_err(CustomError::from)?
                        .is_none()
                {
                    return Ok(false);
                }
                let action = NewEpisode {
                    listener: listener.clone(),
                    device: DEFAULT_DEVICE.to_string(),
                    podcast: podcast.rssfeed.clone(),
                    episode: episode.url.clone(),
                    timestamp: at,
                    guid: Some(episode.guid.clone()),
                    action: "play".to_string(),
                    started: Some(position),
                    position: Some(position),
                    total: Some(total),
                };
                self.store_progress(finished, |conn| create_on(conn, action))?;
            }
        }
        Ok(true)
    }

    pub fn get_watchlog_by_device_and_episode(
        &self,
        username: &str,
        episode_guid: &str,
        device_id: &str,
    ) -> Result<Option<Episode>, CustomError> {
        let Ok(listener) = self.listener(username) else {
            return Ok(None);
        };
        self.actions
            .find_by_device_and_guid(&listener, device_id, episode_guid)
            .map_err(Into::into)
    }

    fn calculate_listened_delta(
        previous_position: Option<i32>,
        previous_timestamp: Option<NaiveDateTime>,
        current_position: i32,
        now: NaiveDateTime,
    ) -> i32 {
        let Some(previous_position) = previous_position else {
            return 0;
        };

        if current_position <= previous_position {
            return 0;
        }

        let raw_delta = current_position.saturating_sub(previous_position);
        let Some(previous_timestamp) = previous_timestamp else {
            return raw_delta;
        };

        let elapsed = now
            .signed_duration_since(previous_timestamp)
            .num_seconds()
            .max(0);
        let max_allowed = elapsed.saturating_add(LISTENING_DELTA_GRACE_SECONDS);
        raw_delta.min(max_allowed.min(i64::from(i32::MAX)) as i32)
    }
}

/// Whether `position` is the end of the episode, and the action before was not.
fn comes_to_the_end(previous: Option<&Episode>, position: i32, total: i32) -> bool {
    let was_finished = previous.is_some_and(|previous| {
        is_finished(
            previous.position.unwrap_or(0),
            previous.total.unwrap_or(total),
        )
    });
    is_finished(position, total) && !was_finished
}

/// Started but not finished, by the same measure as the UI and the app.
fn is_in_progress(action: &Episode, episode: &PodcastEpisode) -> bool {
    let position = action.position.unwrap_or(0);
    let total = action
        .total
        .filter(|total| *total > 0)
        .unwrap_or(episode.total_time);
    total > 0 && position > 0 && !is_finished(position, total)
}

impl WatchtimeApplicationService for WatchtimeUseCase {
    type Error = CustomError;
    type EpisodeDto = EpisodeDto;
    type LastWatchedItem =
        PodcastWatchedEpisodeModelWithPodcastEpisode<PodcastEpisodeDto, PodcastDto, EpisodeDto>;

    fn log_watchtime(
        &self,
        username: String,
        request: PodcastWatchedPostModel,
    ) -> Result<(), Self::Error> {
        self.log_watchtime(&request.podcast_episode_id, request.time, username)
    }

    fn get_last_watched(
        &self,
        user: &Principal,
        page: LastPlayedPage,
        api_key: Option<&str>,
        server_url: &str,
    ) -> Result<Vec<Self::LastWatchedItem>, Self::Error> {
        self.get_last_watched_episodes(user, page).map(|items| {
            items
                .into_iter()
                .map(|(podcast_episode, episode, podcast)| {
                    PodcastWatchedEpisodeModelWithPodcastEpisode {
                        podcast_episode: PodcastEpisodeDto::from_episode_with_user(
                            &self.urls,
                            podcast_episode,
                            api_key,
                            None::<FavoritePodcastEpisode>,
                            server_url,
                        ),
                        podcast: map_podcast_to_dto(podcast.into(), server_url),
                        episode: map_episode_to_dto(&episode),
                    }
                })
                .collect()
        })
    }

    fn get_watchtime(
        &self,
        episode_id: &str,
        username: &str,
    ) -> Result<Option<Self::EpisodeDto>, Self::Error> {
        self.get_watchtime(episode_id, username)
            .map(|episode| episode.as_ref().map(map_episode_to_dto))
    }
}

#[cfg(test)]
mod tests {
    use super::WatchtimeUseCase;
    use chrono::{NaiveDate, NaiveDateTime};

    fn dt(hour: u32, minute: u32, second: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 2, 27)
            .unwrap()
            .and_hms_opt(hour, minute, second)
            .unwrap()
    }

    #[test]
    fn calculate_listened_delta_returns_zero_without_previous_position() {
        let delta = WatchtimeUseCase::calculate_listened_delta(None, None, 10, dt(10, 0, 0));
        assert_eq!(delta, 0);
    }

    #[test]
    fn calculate_listened_delta_returns_zero_for_seek_back() {
        let delta = WatchtimeUseCase::calculate_listened_delta(
            Some(30),
            Some(dt(10, 0, 0)),
            20,
            dt(10, 0, 4),
        );
        assert_eq!(delta, 0);
    }

    #[test]
    fn calculate_listened_delta_caps_large_forward_seek() {
        let delta = WatchtimeUseCase::calculate_listened_delta(
            Some(10),
            Some(dt(10, 0, 0)),
            400,
            dt(10, 0, 5),
        );
        assert_eq!(delta, 20);
    }

    #[test]
    fn gpodder_delta_uses_started_position() {
        assert_eq!(
            WatchtimeUseCase::calculate_gpodder_delta(Some(60), Some(10), 180, Some(300)),
            120
        );
    }

    #[test]
    fn gpodder_delta_falls_back_to_previous_position() {
        assert_eq!(
            WatchtimeUseCase::calculate_gpodder_delta(None, Some(100), 160, None),
            60
        );
    }

    #[test]
    fn gpodder_delta_is_zero_without_reference_or_on_seek_back() {
        assert_eq!(
            WatchtimeUseCase::calculate_gpodder_delta(None, None, 160, None),
            0
        );
        assert_eq!(
            WatchtimeUseCase::calculate_gpodder_delta(Some(200), None, 100, None),
            0
        );
    }

    #[test]
    fn gpodder_delta_is_capped_by_total() {
        assert_eq!(
            WatchtimeUseCase::calculate_gpodder_delta(Some(0), None, 5000, Some(300)),
            300
        );
    }

    #[test]
    fn calculate_listened_delta_keeps_regular_progress() {
        let delta = WatchtimeUseCase::calculate_listened_delta(
            Some(100),
            Some(dt(10, 0, 0)),
            108,
            dt(10, 0, 3),
        );
        assert_eq!(delta, 8);
    }
}
