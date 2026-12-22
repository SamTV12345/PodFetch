use crate::domain::bookmark::BookmarkRepository;
use crate::dto::bookmark::{Bookmark, BookmarkCreate};
use common_infrastructure::error::ErrorSeverity::Info;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use std::sync::Arc;
use uuid::Uuid;

/// A user's bookmarks in episodes. Whether an episode exists is the
/// caller's question to the catalog.
#[derive(Clone)]
pub struct BookmarkService {
    repository: Arc<dyn BookmarkRepository<Error = CustomError>>,
}

impl BookmarkService {
    pub fn new(repository: Arc<dyn BookmarkRepository<Error = CustomError>>) -> Self {
        Self { repository }
    }

    pub fn create(
        &self,
        user_id: Uuid,
        episode_id: Uuid,
        create: &BookmarkCreate,
    ) -> Result<Bookmark, CustomError> {
        let bookmark = crate::domain::bookmark::Bookmark::new(
            user_id,
            episode_id,
            create.position,
            &create.note,
        )
        .map_err(|error| CustomErrorInner::BadRequest(error.to_string(), Info))?;
        self.repository.create(bookmark).map(Into::into)
    }

    pub fn list(&self, user_id: Uuid, episode_id: Uuid) -> Result<Vec<Bookmark>, CustomError> {
        self.repository
            .list(user_id, episode_id)
            .map(|bookmarks| bookmarks.into_iter().map(Into::into).collect())
    }

    /// Another user's bookmark is "not found", like one that never was.
    pub fn delete(&self, user_id: Uuid, id: Uuid) -> Result<(), CustomError> {
        if self.repository.delete(user_id, id)? {
            Ok(())
        } else {
            Err(CustomErrorInner::NotFound(Info).into())
        }
    }
}
