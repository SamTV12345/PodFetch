use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Bookmark {
    pub id: String,
    /// Seconds from the start of the episode.
    pub position: i32,
    /// Empty when the user wrote nothing.
    pub note: String,
    pub created_at: NaiveDateTime,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkCreate {
    /// Seconds from the start of the episode.
    pub position: i32,
    /// At most 500 characters.
    #[serde(default)]
    pub note: String,
}

impl From<crate::domain::bookmark::Bookmark> for Bookmark {
    fn from(value: crate::domain::bookmark::Bookmark) -> Self {
        Self {
            id: value.id.to_string(),
            position: value.position,
            note: value.note,
            created_at: value.created_at,
        }
    }
}
