use crate::controllers::podcast_episode_controller::PodcastEpisodeWithHistory;
use crate::episodes::PodcastEpisodeEntity as PodcastEpisode;
use crate::history::map_episode_to_dto;
use crate::podcast_episode_dto::PodcastEpisodeDto;
use chrono::Utc;
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use podfetch_identity::api::Principal;
use podfetch_library::domain::episode_triage::{
    EpisodeTriage, EpisodeTriageRepository, TriageStatus, arrange,
};
use std::sync::Arc;
use uuid::Uuid;

/// Page size cap when listing the inbox / archive.
pub const DEFAULT_PAGE_SIZE: i64 = 30;
/// Upper bound on how many episodes a single "clear inbox" call will dismiss.
/// Generous enough for any realistic inbox while bounding worst-case work.
const CLEAR_INBOX_LIMIT: i64 = 10_000;

#[derive(Clone)]
pub struct EpisodeTriageService {
    repository: Arc<dyn EpisodeTriageRepository<Error = CustomError>>,
    episodes: Arc<crate::episodes::Episodes>,
    watchtime: Arc<crate::usecases::watchtime::WatchtimeUseCase>,
    urls: crate::url_rewriting::UrlConfig,
}

impl EpisodeTriageService {
    pub fn new(
        repository: Arc<dyn EpisodeTriageRepository<Error = CustomError>>,
        episodes: Arc<crate::episodes::Episodes>,
        watchtime: Arc<crate::usecases::watchtime::WatchtimeUseCase>,
        urls: crate::url_rewriting::UrlConfig,
    ) -> Self {
        Self {
            repository,
            episodes,
            watchtime,
            urls,
        }
    }

    /// Build a `PodcastEpisodeWithHistory` DTO for a single episode, attaching
    /// the requesting user's listen history so the UI can render progress.
    fn to_item(
        &self,
        episode: PodcastEpisode,
        user: &Principal,
        api_key: Option<&str>,
        server_url: &str,
    ) -> PodcastEpisodeWithHistory {
        let history = self
            .watchtime
            .get_watchtime(&episode.episode_id, &user.username)
            .ok()
            .flatten();

        PodcastEpisodeWithHistory {
            podcast_episode: PodcastEpisodeDto::from_episode_with_user(
                &self.urls, episode, api_key, None, server_url,
            ),
            podcast_history_item: history.as_ref().map(map_episode_to_dto),
        }
    }

    /// Inbox: non-deleted episodes the user has not triaged yet, regardless of
    /// download state.
    pub fn get_inbox(
        &self,
        user: &Principal,
        api_key: Option<&str>,
        last_date: Option<String>,
        limit: i64,
        server_url: &str,
    ) -> Result<Vec<PodcastEpisodeWithHistory>, CustomError> {
        let triaged = self.repository.list_triaged_episode_ids(user.id.into())?;
        let episodes = self
            .episodes
            .get_inbox_episodes(&triaged, last_date.as_deref(), limit)?;
        Ok(episodes
            .into_iter()
            .map(|episode| self.to_item(episode, user, api_key, server_url))
            .collect())
    }

    /// How many episodes are in the user's inbox.
    pub fn count_inbox(&self, user: &Principal) -> Result<usize, CustomError> {
        let triaged = self.repository.list_triaged_episode_ids(user.id.into())?;
        self.episodes.count_inbox_episodes(&triaged)
    }

    /// Waiting list: episodes the user picked (`queued`), in the user's order.
    /// Includes not-yet-finished downloads so the user sees what they selected.
    pub fn get_waiting_list(
        &self,
        user: &Principal,
        api_key: Option<&str>,
        server_url: &str,
    ) -> Result<Vec<PodcastEpisodeWithHistory>, CustomError> {
        Ok(self
            .repository
            .list_waiting(user.id.into())?
            .into_iter()
            .filter_map(|id| {
                self.episodes
                    .get_podcast_episode_by_internal_id(id)
                    .ok()
                    .flatten()
            })
            .map(|episode| self.to_item(episode, user, api_key, server_url))
            .collect())
    }

    /// Puts the waiting list into the order of `wanted`.
    pub fn arrange_waiting_list(
        &self,
        user: &Principal,
        wanted: &[Uuid],
    ) -> Result<(), CustomError> {
        let current = self.repository.list_waiting(user.id.into())?;
        self.repository
            .set_waiting_order(user.id.into(), &arrange(&current, wanted))
    }

    /// Takes every episode off the waiting list, like dismissing each one.
    pub fn clear_waiting_list(&self, user: &Principal) -> Result<usize, CustomError> {
        self.repository
            .leave_waiting_list(user.id.into(), None, TriageStatus::Dismissed)
    }

    /// Archive: every downloaded, non-deleted episode, newest first.
    pub fn get_archive(
        &self,
        user: &Principal,
        api_key: Option<&str>,
        last_date: Option<String>,
        limit: i64,
        server_url: &str,
    ) -> Result<Vec<PodcastEpisodeWithHistory>, CustomError> {
        let episodes = self
            .episodes
            .get_downloaded_episodes_paginated(last_date.as_deref(), limit)?;
        Ok(episodes
            .into_iter()
            .map(|episode| self.to_item(episode, user, api_key, server_url))
            .collect())
    }

    /// Record a triage decision for an episode. Triggering the actual download
    /// for `queued` episodes is the controller's responsibility.
    pub fn set_status(
        &self,
        user_id: Uuid,
        episode_id: Uuid,
        status: TriageStatus,
    ) -> Result<(), CustomError> {
        self.repository.upsert(EpisodeTriage {
            user_id,
            episode_id,
            status,
            updated_at: Utc::now().naive_utc(),
        })
    }

    /// Dismiss every episode currently in the user's inbox.
    pub fn clear_inbox(&self, user: &Principal) -> Result<usize, CustomError> {
        let triaged = self.repository.list_triaged_episode_ids(user.id.into())?;
        let inbox = self
            .episodes
            .get_inbox_episodes(&triaged, None, CLEAR_INBOX_LIMIT)?;
        let now = Utc::now().naive_utc();

        let mut dismissed = 0usize;
        for episode in inbox {
            let episode_id = Uuid::parse_str(&episode.id).map_err(|_| -> CustomError {
                CustomErrorInner::Conflict(
                    format!("stored episode id '{}' is not a uuid", episode.id),
                    ErrorSeverity::Error,
                )
                .into()
            })?;
            self.repository.upsert(EpisodeTriage {
                user_id: user.id.into(),
                episode_id,
                status: TriageStatus::Dismissed,
                updated_at: now,
            })?;
            dismissed += 1;
        }
        Ok(dismissed)
    }

    /// Remove all triage rows referencing an episode (cleanup on episode/podcast
    /// deletion).
    pub fn delete_triage_for_episode(&self, episode_id: Uuid) -> Result<(), CustomError> {
        self.repository.delete_by_episode_id(episode_id)?;
        Ok(())
    }
}
