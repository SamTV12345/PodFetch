use crate::domain::episode_triage::{EpisodeTriage, EpisodeTriageRepository, TriageStatus};
use chrono::{NaiveDateTime, Utc};
use common_infrastructure::db::{DBType, Database, PersistenceError};
use diesel::prelude::{Insertable, Queryable, Selectable, SelectableHelper};
use diesel::{
    Connection, ExpressionMethods, OptionalExtension, QueryDsl, QueryResult, RunQueryDsl,
};
use uuid::Uuid;

diesel::table! {
    episode_triages (user_id, episode_id) {
        user_id -> Text,
        episode_id -> Text,
        status -> Text,
        updated_at -> Timestamp,
        position -> Nullable<Integer>,
    }
}

#[derive(Queryable, Selectable, Clone)]
#[diesel(table_name = episode_triages)]
struct EpisodeTriageEntity {
    user_id: String,
    episode_id: String,
    status: String,
    updated_at: NaiveDateTime,
}

#[derive(Insertable, Clone)]
#[diesel(table_name = episode_triages)]
struct EpisodeTriageInsertEntity {
    user_id: String,
    episode_id: String,
    status: String,
    updated_at: NaiveDateTime,
    position: Option<i32>,
}

impl From<EpisodeTriageEntity> for EpisodeTriage {
    fn from(value: EpisodeTriageEntity) -> Self {
        Self {
            user_id: Uuid::parse_str(&value.user_id).expect("valid uuid in db"),
            episode_id: Uuid::parse_str(&value.episode_id).expect("valid uuid in db"),
            // A row whose status no longer parses (only possible after a manual
            // DB edit, given the CHECK constraint) is treated as dismissed so
            // it stays out of the inbox rather than crashing the listing.
            status: TriageStatus::from_string(&value.status).unwrap_or(TriageStatus::Dismissed),
            updated_at: value.updated_at,
        }
    }
}

/// The place behind the last queued episode of the user.
fn end_of_waiting_list(conn: &mut DBType, user_id: &str) -> QueryResult<i32> {
    episode_triages::table
        .filter(episode_triages::user_id.eq(user_id))
        .filter(episode_triages::status.eq(TriageStatus::Queued.as_str()))
        .select(diesel::dsl::max(episode_triages::position))
        .first::<Option<i32>>(conn)
        .map(|last| last.map_or(0, |last| last.saturating_add(1)))
}

pub struct DieselEpisodeTriageRepository {
    database: Database,
}

impl DieselEpisodeTriageRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl EpisodeTriageRepository for DieselEpisodeTriageRepository {
    type Error = PersistenceError;

    fn get(&self, user_id: Uuid, episode_id: Uuid) -> Result<Option<EpisodeTriage>, Self::Error> {
        use self::episode_triages::dsl as et_dsl;
        use self::episode_triages::table as et_table;

        et_table
            .filter(et_dsl::user_id.eq(user_id.to_string()))
            .filter(et_dsl::episode_id.eq(episode_id.to_string()))
            .select(EpisodeTriageEntity::as_select())
            .first::<EpisodeTriageEntity>(&mut self.database.connection()?)
            .optional()
            .map(|triage| triage.map(Into::into))
            .map_err(Into::into)
    }

    fn upsert(&self, triage: EpisodeTriage) -> Result<(), Self::Error> {
        let user_id = triage.user_id.to_string();
        let episode_id = triage.episode_id.to_string();
        let conn = &mut self.database.connection()?;

        let row = episode_triages::table.find((&user_id, &episode_id));
        let existing = row
            .select((episode_triages::status, episode_triages::position))
            .first::<(String, Option<i32>)>(conn)
            .optional()?;
        // Two episodes queued at the very same moment may get the same place;
        // `list_waiting` still has a fixed order for them.
        let place = match (triage.status, &existing) {
            (TriageStatus::Queued, Some((status, Some(place))))
                if status == TriageStatus::Queued.as_str() =>
            {
                Some(*place)
            }
            (TriageStatus::Queued, _) => Some(end_of_waiting_list(conn, &user_id)?),
            _ => None,
        };
        if existing.is_some() {
            diesel::update(row)
                .set((
                    episode_triages::status.eq(triage.status.as_str()),
                    episode_triages::updated_at.eq(triage.updated_at),
                    episode_triages::position.eq(place),
                ))
                .execute(conn)
        } else {
            diesel::insert_into(episode_triages::table)
                .values(EpisodeTriageInsertEntity {
                    user_id: user_id.clone(),
                    episode_id: episode_id.clone(),
                    status: triage.status.as_str().to_string(),
                    updated_at: triage.updated_at,
                    position: place,
                })
                .execute(conn)
        }
        .map(|_| ())
        .map_err(Into::into)
    }

    fn delete(&self, user_id: Uuid, episode_id: Uuid) -> Result<usize, Self::Error> {
        use self::episode_triages::dsl as et_dsl;
        use self::episode_triages::table as et_table;

        diesel::delete(
            et_table
                .filter(et_dsl::user_id.eq(user_id.to_string()))
                .filter(et_dsl::episode_id.eq(episode_id.to_string())),
        )
        .execute(&mut self.database.connection()?)
        .map_err(Into::into)
    }

    fn delete_by_episode_id(&self, episode_id: Uuid) -> Result<usize, Self::Error> {
        use self::episode_triages::dsl as et_dsl;
        use self::episode_triages::table as et_table;

        diesel::delete(et_table.filter(et_dsl::episode_id.eq(episode_id.to_string())))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn delete_by_user_id(&self, user_id: Uuid) -> Result<usize, Self::Error> {
        use self::episode_triages::dsl as et_dsl;
        use self::episode_triages::table as et_table;

        diesel::delete(et_table.filter(et_dsl::user_id.eq(user_id.to_string())))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn list_waiting(&self, user_id: Uuid) -> Result<Vec<Uuid>, Self::Error> {
        episode_triages::table
            .filter(episode_triages::user_id.eq(user_id.to_string()))
            .filter(episode_triages::status.eq(TriageStatus::Queued.as_str()))
            // The id only settles ties, so the order never changes by itself.
            .order_by((
                episode_triages::position.asc(),
                episode_triages::episode_id.asc(),
            ))
            .select(episode_triages::episode_id)
            .load::<String>(&mut self.database.connection()?)
            .map(|ids| {
                ids.into_iter()
                    .filter_map(|id| Uuid::parse_str(&id).ok())
                    .collect()
            })
            .map_err(Into::into)
    }

    fn set_waiting_order(&self, user_id: Uuid, order: &[Uuid]) -> Result<(), Self::Error> {
        let user_id = user_id.to_string();
        let conn = &mut self.database.connection()?;
        conn.transaction(|conn| {
            for (place, episode_id) in (0i32..).zip(order) {
                diesel::update(
                    episode_triages::table
                        .find((&user_id, episode_id.to_string()))
                        .filter(episode_triages::status.eq(TriageStatus::Queued.as_str())),
                )
                .set(episode_triages::position.eq(place))
                .execute(conn)?;
            }
            Ok(())
        })
        .map_err(|error: diesel::result::Error| error.into())
    }

    fn leave_waiting_list(
        &self,
        user_id: Uuid,
        only: Option<&[Uuid]>,
        status: TriageStatus,
    ) -> Result<usize, Self::Error> {
        let user_id = user_id.to_string();
        let conn = &mut self.database.connection()?;
        let queued = || {
            episode_triages::table
                .filter(episode_triages::user_id.eq(&user_id))
                .filter(episode_triages::status.eq(TriageStatus::Queued.as_str()))
        };
        let changes = (
            episode_triages::status.eq(status.as_str()),
            episode_triages::updated_at.eq(Utc::now().naive_utc()),
            episode_triages::position.eq(None::<i32>),
        );
        let Some(only) = only else {
            return diesel::update(queued())
                .set(changes)
                .execute(conn)
                .map_err(Into::into);
        };
        conn.transaction(|conn| {
            let mut left = 0;
            // Chunked to stay below the bind parameter limit.
            for chunk in only.chunks(500) {
                let ids: Vec<String> = chunk.iter().map(Uuid::to_string).collect();
                left += diesel::update(queued().filter(episode_triages::episode_id.eq_any(ids)))
                    .set(changes)
                    .execute(conn)?;
            }
            Ok(left)
        })
        .map_err(|error: diesel::result::Error| error.into())
    }

    fn list_triaged_episode_ids(&self, user_id: Uuid) -> Result<Vec<Uuid>, Self::Error> {
        use self::episode_triages::dsl as et_dsl;
        use self::episode_triages::table as et_table;

        et_table
            .filter(et_dsl::user_id.eq(user_id.to_string()))
            .select(et_dsl::episode_id)
            .load::<String>(&mut self.database.connection()?)
            .map(|ids| {
                ids.into_iter()
                    .filter_map(|id| Uuid::parse_str(&id).ok())
                    .collect()
            })
            .map_err(Into::into)
    }
}
