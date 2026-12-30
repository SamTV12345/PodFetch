use crate::domain::session::{Session, SessionRepository};
use chrono::NaiveDateTime;
use common_infrastructure::db::{Database, PersistenceError};
use diesel::prelude::{Insertable, Queryable};
use diesel::{ExpressionMethods, OptionalExtension, QueryDsl, RunQueryDsl};
use uuid::Uuid;

diesel::table! {
    sessions (user_id, session_id) {
        user_id -> Text,
        username -> Text,
        session_id -> Text,
        expires -> Timestamp,
    }
}

#[derive(Queryable, Insertable, Clone)]
#[diesel(table_name = sessions)]
struct SessionEntity {
    user_id: String,
    username: String,
    session_id: String,
    expires: NaiveDateTime,
}

impl From<SessionEntity> for Session {
    fn from(value: SessionEntity) -> Self {
        Self {
            user_id: Uuid::parse_str(&value.user_id).expect("valid uuid in db"),
            username: value.username,
            session_id: value.session_id,
            expires: value.expires,
        }
    }
}

impl From<Session> for SessionEntity {
    fn from(value: Session) -> Self {
        Self {
            user_id: value.user_id.to_string(),
            username: value.username,
            session_id: value.session_id,
            expires: value.expires,
        }
    }
}

pub struct DieselSessionRepository {
    database: Database,
}

impl DieselSessionRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl SessionRepository for DieselSessionRepository {
    type Error = PersistenceError;

    fn create(&self, session: Session) -> Result<Session, Self::Error> {
        use self::sessions::dsl::*;

        let entity = SessionEntity::from(session);
        let mut conn = self.database.connection()?;
        common_infrastructure::write_returning!(
            conn,
            diesel::insert_into(sessions).values(&entity),
            sessions.find((&entity.user_id, &entity.session_id)),
            SessionEntity
        )
        .map(Into::into)
        .map_err(Into::into)
    }

    fn find_by_session_id(&self, session_to_find: &str) -> Result<Option<Session>, Self::Error> {
        use self::sessions::dsl::*;

        sessions
            .filter(session_id.eq(session_to_find))
            .first::<SessionEntity>(&mut self.database.connection()?)
            .optional()
            .map(|session| session.map(Into::into))
            .map_err(Into::into)
    }

    fn delete_by_user_id(&self, user_id_to_delete: Uuid) -> Result<usize, Self::Error> {
        use self::sessions::dsl::*;

        diesel::delete(sessions.filter(user_id.eq(user_id_to_delete.to_string())))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn cleanup_expired(&self, now: NaiveDateTime) -> Result<usize, Self::Error> {
        use self::sessions::dsl::*;

        diesel::delete(sessions.filter(expires.lt(now)))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }
}
