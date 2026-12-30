use crate::domain::bookmark::{Bookmark, BookmarkRepository};
use chrono::NaiveDateTime;
use common_infrastructure::db::{Database, PersistenceError};
use diesel::prelude::{Insertable, Queryable};
use diesel::{ExpressionMethods, QueryDsl, RunQueryDsl};
use uuid::Uuid;

/// Databases limit the parameters of one statement.
const DELETE_CHUNK: usize = 500;

diesel::table! {
    bookmarks (id) {
        id -> Text,
        user_id -> Text,
        episode_id -> Text,
        position -> Integer,
        note -> Text,
        created_at -> Timestamp,
    }
}

#[derive(Queryable, Insertable, Debug, Clone)]
#[diesel(table_name = bookmarks)]
struct BookmarkEntity {
    id: String,
    user_id: String,
    episode_id: String,
    position: i32,
    note: String,
    created_at: NaiveDateTime,
}

impl From<BookmarkEntity> for Bookmark {
    fn from(value: BookmarkEntity) -> Self {
        Self {
            id: Uuid::parse_str(&value.id).expect("valid uuid in db"),
            user_id: Uuid::parse_str(&value.user_id).expect("valid uuid in db"),
            episode_id: Uuid::parse_str(&value.episode_id).expect("valid uuid in db"),
            position: value.position,
            note: value.note,
            created_at: value.created_at,
        }
    }
}

impl From<Bookmark> for BookmarkEntity {
    fn from(value: Bookmark) -> Self {
        Self {
            id: value.id.to_string(),
            user_id: value.user_id.to_string(),
            episode_id: value.episode_id.to_string(),
            position: value.position,
            note: value.note,
            created_at: value.created_at,
        }
    }
}

pub struct DieselBookmarkRepository {
    database: Database,
}

impl DieselBookmarkRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl BookmarkRepository for DieselBookmarkRepository {
    type Error = PersistenceError;

    fn create(&self, bookmark: Bookmark) -> Result<Bookmark, Self::Error> {
        let entity = BookmarkEntity::from(bookmark);
        let mut conn = self.database.connection()?;
        common_infrastructure::write_returning!(
            conn,
            diesel::insert_into(bookmarks::table).values(&entity),
            bookmarks::table.find(&entity.id),
            BookmarkEntity
        )
        .map(Into::into)
        .map_err(Into::into)
    }

    fn list(&self, user_id: Uuid, episode_id: Uuid) -> Result<Vec<Bookmark>, Self::Error> {
        bookmarks::table
            .filter(bookmarks::user_id.eq(user_id.to_string()))
            .filter(bookmarks::episode_id.eq(episode_id.to_string()))
            .order((bookmarks::position.asc(), bookmarks::created_at.asc()))
            .load::<BookmarkEntity>(&mut self.database.connection()?)
            .map(|found| found.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn delete(&self, user_id: Uuid, id: Uuid) -> Result<bool, Self::Error> {
        diesel::delete(
            bookmarks::table
                .filter(bookmarks::id.eq(id.to_string()))
                .filter(bookmarks::user_id.eq(user_id.to_string())),
        )
        .execute(&mut self.database.connection()?)
        .map(|deleted| deleted > 0)
        .map_err(Into::into)
    }

    fn delete_by_user_id(&self, user_id: Uuid) -> Result<usize, Self::Error> {
        diesel::delete(bookmarks::table.filter(bookmarks::user_id.eq(user_id.to_string())))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn delete_by_episode_ids(&self, episode_ids: &[Uuid]) -> Result<usize, Self::Error> {
        let mut connection = self.database.connection()?;
        let mut deleted = 0;
        for chunk in episode_ids.chunks(DELETE_CHUNK) {
            let ids: Vec<String> = chunk.iter().map(Uuid::to_string).collect();
            deleted += diesel::delete(bookmarks::table.filter(bookmarks::episode_id.eq_any(ids)))
                .execute(&mut connection)?;
        }
        Ok(deleted)
    }
}
