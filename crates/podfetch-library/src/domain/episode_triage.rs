use chrono::NaiveDateTime;
use std::collections::HashSet;
use uuid::Uuid;

/// The triage decision a user has made about a podcast episode.
///
/// There is deliberately no `Inbox` variant: an episode is "in the inbox"
/// precisely when no [`EpisodeTriage`] row exists for the `(user, episode)`
/// pair. That keeps newly discovered episodes flowing into the inbox without
/// having to fan-out a row to every user on every feed refresh.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TriageStatus {
    /// Picked from the inbox to listen to — shown in the waiting list.
    Queued,
    /// Listened to / kept only for the downloaded-episodes archive.
    Archived,
    /// Not interesting — removed from the inbox.
    Dismissed,
}

impl TriageStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            TriageStatus::Queued => "queued",
            TriageStatus::Archived => "archived",
            TriageStatus::Dismissed => "dismissed",
        }
    }

    pub fn from_string(value: &str) -> Option<Self> {
        match value {
            "queued" => Some(TriageStatus::Queued),
            "archived" => Some(TriageStatus::Archived),
            "dismissed" => Some(TriageStatus::Dismissed),
            _ => None,
        }
    }
}

/// Per-user triage state for a single podcast episode.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EpisodeTriage {
    pub user_id: Uuid,
    pub episode_id: Uuid,
    pub status: TriageStatus,
    pub updated_at: NaiveDateTime,
}

/// The waiting list `current` in the order the user asked for. Episodes the
/// list doesn't have are ignored; episodes `wanted` doesn't name (queued on
/// another device in the meantime) follow in the order they had.
pub fn arrange(current: &[Uuid], wanted: &[Uuid]) -> Vec<Uuid> {
    let queued: HashSet<Uuid> = current.iter().copied().collect();
    let mut placed = HashSet::new();
    wanted
        .iter()
        .chain(current)
        .copied()
        .filter(|id| queued.contains(id) && placed.insert(*id))
        .collect()
}

/// Repository trait for per-user episode triage persistence.
pub trait EpisodeTriageRepository: Send + Sync {
    type Error;

    /// Fetch the triage row for a `(user, episode)` pair, if any.
    fn get(&self, user_id: Uuid, episode_id: Uuid) -> Result<Option<EpisodeTriage>, Self::Error>;

    /// Insert or update the triage state for a `(user, episode)` pair. A newly
    /// queued episode goes to the end of the waiting list; one that is on it
    /// already keeps its place.
    fn upsert(&self, triage: EpisodeTriage) -> Result<(), Self::Error>;

    /// Remove the triage row, returning the episode to the user's inbox.
    fn delete(&self, user_id: Uuid, episode_id: Uuid) -> Result<usize, Self::Error>;

    /// Remove every triage row referencing an episode (e.g. on episode/podcast
    /// deletion) across all users.
    fn delete_by_episode_id(&self, episode_id: Uuid) -> Result<usize, Self::Error>;

    /// Remove every triage row of a user (e.g. on user deletion).
    fn delete_by_user_id(&self, user_id: Uuid) -> Result<usize, Self::Error>;

    /// The ids of the queued episodes, in the order of the waiting list.
    fn list_waiting(&self, user_id: Uuid) -> Result<Vec<Uuid>, Self::Error>;

    /// Gives the queued episodes the places they have in `order`.
    fn set_waiting_order(&self, user_id: Uuid, order: &[Uuid]) -> Result<(), Self::Error>;

    /// Takes episodes off the waiting list, all of them without `only`, and
    /// gives them `status`. Returns how many were on it.
    fn leave_waiting_list(
        &self,
        user_id: Uuid,
        only: Option<&[Uuid]>,
        status: TriageStatus,
    ) -> Result<usize, Self::Error>;

    /// Every episode id the user has triaged (any status). Used to exclude
    /// already-decided episodes from the inbox.
    fn list_triaged_episode_ids(&self, user_id: Uuid) -> Result<Vec<Uuid>, Self::Error>;
}

#[cfg(test)]
mod tests {
    use super::arrange;
    use uuid::Uuid;

    fn ids<const N: usize>() -> [Uuid; N] {
        std::array::from_fn(|n| Uuid::from_u128(n as u128 + 1))
    }

    #[test]
    fn the_list_takes_the_order_the_user_asked_for() {
        let [a, b, c] = ids();
        assert_eq!(arrange(&[a, b, c], &[c, a, b]), [c, a, b]);
    }

    #[test]
    fn episodes_queued_in_the_meantime_follow_and_none_gets_lost() {
        let [a, b, c, d] = ids();
        assert_eq!(arrange(&[a, b, c, d], &[b, a]), [b, a, c, d]);
    }

    #[test]
    fn episodes_that_are_not_queued_or_named_twice_do_not_get_in() {
        let [a, b, gone] = ids();
        assert_eq!(arrange(&[a, b], &[b, gone, b, a]), [b, a]);
    }
}
