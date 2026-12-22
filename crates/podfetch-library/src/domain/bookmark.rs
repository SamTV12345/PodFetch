use chrono::NaiveDateTime;
use uuid::Uuid;

/// The longest note, in characters.
pub const MAX_NOTE_LENGTH: usize = 500;

/// A place in an episode a user wants to find again.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bookmark {
    pub id: Uuid,
    pub user_id: Uuid,
    pub episode_id: Uuid,
    /// Seconds from the start of the episode.
    pub position: i32,
    /// What it is about; empty when the user wrote nothing.
    pub note: String,
    pub created_at: NaiveDateTime,
}

/// Why a bookmark can't be set.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum BookmarkError {
    #[error("The position must not be negative")]
    NegativePosition,
    #[error("The note must not be longer than {MAX_NOTE_LENGTH} characters")]
    NoteTooLong,
}

impl Bookmark {
    pub fn new(
        user_id: Uuid,
        episode_id: Uuid,
        position: i32,
        note: &str,
    ) -> Result<Self, BookmarkError> {
        let note = note.trim();
        if position < 0 {
            return Err(BookmarkError::NegativePosition);
        }
        if note.chars().count() > MAX_NOTE_LENGTH {
            return Err(BookmarkError::NoteTooLong);
        }
        Ok(Self {
            id: Uuid::new_v4(),
            user_id,
            episode_id,
            position,
            note: note.to_string(),
            created_at: chrono::Utc::now().naive_utc(),
        })
    }
}

pub trait BookmarkRepository: Send + Sync {
    type Error;

    fn create(&self, bookmark: Bookmark) -> Result<Bookmark, Self::Error>;
    /// The user's bookmarks in an episode, in the order of the episode.
    fn list(&self, user_id: Uuid, episode_id: Uuid) -> Result<Vec<Bookmark>, Self::Error>;
    /// Deletes a bookmark of this user; returns whether there was one.
    fn delete(&self, user_id: Uuid, id: Uuid) -> Result<bool, Self::Error>;
    fn delete_by_user_id(&self, user_id: Uuid) -> Result<usize, Self::Error>;
    fn delete_by_episode_ids(&self, episode_ids: &[Uuid]) -> Result<usize, Self::Error>;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bookmark(position: i32, note: &str) -> Result<Bookmark, BookmarkError> {
        Bookmark::new(Uuid::new_v4(), Uuid::new_v4(), position, note)
    }

    #[test]
    fn a_note_is_trimmed_and_may_be_empty() {
        assert_eq!(bookmark(0, "  Buchtipp ").unwrap().note, "Buchtipp");
        assert_eq!(bookmark(0, " ").unwrap().note, "");
    }

    #[test]
    fn the_length_of_a_note_counts_characters_not_bytes() {
        assert!(bookmark(0, &"ü".repeat(MAX_NOTE_LENGTH)).is_ok());
        assert_eq!(
            bookmark(0, &"ü".repeat(MAX_NOTE_LENGTH + 1)),
            Err(BookmarkError::NoteTooLong)
        );
    }

    #[test]
    fn a_position_before_the_start_is_refused() {
        assert_eq!(bookmark(-1, ""), Err(BookmarkError::NegativePosition));
    }
}
