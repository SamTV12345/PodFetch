use crate::domain::episode::{
    Episode, EpisodeRepository, LastPlayedPage, Listener, NewEpisode, is_finished,
};
use chrono::NaiveDateTime;
use common_infrastructure::db::{DBType, Database, PersistenceError};
use diesel::prelude::*;
use diesel::{BoolExpressionMethods, ExpressionMethods, OptionalExtension, QueryDsl, RunQueryDsl};
use std::collections::HashMap;
use uuid::Uuid;

diesel::table! {
    episodes (id) {
        id -> Text,
        user_id -> Text,
        device -> Text,
        podcast -> Text,
        episode -> Text,
        timestamp -> Timestamp,
        guid -> Nullable<Text>,
        action -> Text,
        started -> Nullable<Integer>,
        position -> Nullable<Integer>,
        total -> Nullable<Integer>,
    }
}

#[derive(Queryable, Selectable, Insertable, Debug, Clone, PartialEq, Eq)]
#[diesel(table_name = episodes)]
struct EpisodeRow {
    id: String,
    user_id: String,
    device: String,
    podcast: String,
    episode: String,
    timestamp: NaiveDateTime,
    guid: Option<String>,
    action: String,
    started: Option<i32>,
    position: Option<i32>,
    total: Option<i32>,
}

impl EpisodeRow {
    fn into_domain(self, listener: &Listener) -> Episode {
        Episode {
            id: Uuid::parse_str(&self.id).expect("valid uuid in db"),
            user_id: listener.id,
            username: listener.username.clone(),
            device: self.device,
            podcast: self.podcast,
            episode: self.episode,
            timestamp: self.timestamp,
            guid: self.guid,
            action: self.action,
            started: self.started,
            position: self.position,
            total: self.total,
        }
    }
}

fn listener_of(episode: &Episode) -> Listener {
    Listener::new(episode.user_id, episode.username.clone())
}

/// The latest action of each episode of the listener, if it is a `play`.
fn last_played(
    listener: &Listener,
    in_progress: bool,
) -> episodes::BoxedQuery<'static, <DBType as diesel::Connection>::Backend> {
    let newer = diesel::alias!(episodes as newer);
    let user_id = listener.id.to_string();
    let query = episodes::table
        .filter(episodes::user_id.eq(user_id.clone()))
        .filter(episodes::action.eq("play"))
        .filter(diesel::dsl::not(diesel::dsl::exists(
            newer
                .filter(newer.field(episodes::user_id).eq(user_id))
                .filter(newer.field(episodes::episode).eq(episodes::episode))
                .filter(newer.field(episodes::timestamp).gt(episodes::timestamp)),
        )))
        .into_boxed();
    if in_progress {
        query.filter(episodes::position.gt(0)).filter(
            episodes::total
                .is_null()
                .or(episodes::total.le(0))
                .or(episodes::position.lt(episodes::total)),
        )
    } else {
        query
    }
}

/// Stores an action on `conn`, e.g. together with an event.
pub fn create_on(conn: &mut DBType, episode: NewEpisode) -> QueryResult<Episode> {
    let row = EpisodeRow {
        id: Uuid::now_v7().to_string(),
        user_id: episode.listener.id.to_string(),
        device: episode.device,
        podcast: episode.podcast,
        episode: episode.episode,
        timestamp: episode.timestamp,
        guid: episode.guid,
        action: episode.action,
        started: episode.started,
        position: episode.position,
        total: episode.total,
    };
    common_infrastructure::write_returning!(
        *conn,
        diesel::insert_into(episodes::table).values(&row),
        episodes::table.find(&row.id),
        EpisodeRow
    )
    .map(|row| row.into_domain(&episode.listener))
}

/// [`EpisodeRepository::update_position`] on `conn`.
pub fn update_position_on(
    conn: &mut DBType,
    id: Uuid,
    position: i32,
    timestamp: NaiveDateTime,
) -> QueryResult<()> {
    diesel::update(episodes::table.filter(episodes::id.eq(id.to_string())))
        .set((
            episodes::started.eq(position),
            episodes::position.eq(position),
            episodes::timestamp.eq(timestamp),
        ))
        .execute(conn)
        .map(|_| ())
}

/// [`EpisodeRepository::update_progress`] on `conn`.
pub fn update_progress_on(
    conn: &mut DBType,
    id: Uuid,
    position: i32,
    total: Option<i32>,
    timestamp: NaiveDateTime,
) -> QueryResult<()> {
    diesel::update(episodes::table.filter(episodes::id.eq(id.to_string())))
        .set((
            episodes::action.eq("play"),
            episodes::started.eq(position),
            episodes::position.eq(position),
            total.map(|total| episodes::total.eq(total)),
            episodes::timestamp.eq(timestamp),
        ))
        .execute(conn)
        .map(|_| ())
}

pub struct DieselEpisodeRepository {
    database: Database,
}

impl DieselEpisodeRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl EpisodeRepository for DieselEpisodeRepository {
    type Error = PersistenceError;

    fn create(&self, episode: NewEpisode) -> Result<Episode, Self::Error> {
        create_on(&mut *self.database.connection()?, episode).map_err(Into::into)
    }

    fn find_duplicate_action(&self, episode: &Episode) -> Result<Option<Episode>, Self::Error> {
        episodes::table
            .filter(
                episodes::user_id
                    .eq(episode.user_id.to_string())
                    .and(episodes::timestamp.eq(episode.timestamp))
                    .and(episodes::device.eq(&episode.device))
                    .and(episodes::podcast.eq(&episode.podcast))
                    .and(episodes::episode.eq(&episode.episode)),
            )
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|row| row.map(|row| row.into_domain(&listener_of(episode))))
            .map_err(Into::into)
    }

    fn insert_episode(&self, episode: &Episode) -> Result<Episode, Self::Error> {
        if let Some(existing) = self.find_duplicate_action(episode)? {
            return Ok(existing);
        }
        self.create(NewEpisode::from(episode.clone()))
    }

    fn find_by_device_and_guid(
        &self,
        listener: &Listener,
        device: &str,
        guid: &str,
    ) -> Result<Option<Episode>, Self::Error> {
        episodes::table
            .filter(episodes::user_id.eq(listener.id.to_string()))
            .filter(episodes::device.eq(device))
            .filter(episodes::guid.eq(guid))
            .order_by(episodes::timestamp.desc())
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|row| row.map(|row| row.into_domain(listener)))
            .map_err(Into::into)
    }

    fn find_latest_by_guid(
        &self,
        listener: &Listener,
        guid: &str,
    ) -> Result<Option<Episode>, Self::Error> {
        episodes::table
            .filter(episodes::user_id.eq(listener.id.to_string()))
            .filter(episodes::guid.eq(guid))
            .order_by(episodes::timestamp.desc())
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|row| row.map(|row| row.into_domain(listener)))
            .map_err(Into::into)
    }

    fn find_latest_by_guids(
        &self,
        listener: &Listener,
        guids: &[String],
    ) -> Result<Vec<Episode>, Self::Error> {
        let conn = &mut self.database.connection()?;
        let mut latest: HashMap<String, EpisodeRow> = HashMap::new();
        // Chunked to stay below the bind parameter limit.
        for chunk in guids.chunks(500) {
            let rows = episodes::table
                .filter(episodes::user_id.eq(listener.id.to_string()))
                .filter(episodes::guid.eq_any(chunk))
                .load::<EpisodeRow>(conn)?;
            for row in rows {
                let Some(guid) = row.guid.clone() else {
                    continue;
                };
                match latest.get(&guid) {
                    Some(current) if current.timestamp >= row.timestamp => {}
                    _ => {
                        latest.insert(guid, row);
                    }
                }
            }
        }
        Ok(latest
            .into_values()
            .map(|row| row.into_domain(listener))
            .collect())
    }

    fn find_actions(
        &self,
        listener: &Listener,
        since: Option<NaiveDateTime>,
        device: Option<&str>,
        podcast: Option<&str>,
        default_device: Option<&str>,
    ) -> Result<Vec<Episode>, Self::Error> {
        let mut query = episodes::table
            .filter(episodes::user_id.eq(listener.id.to_string()))
            .into_boxed();
        if let Some(since) = since {
            query = query.filter(episodes::timestamp.ge(since));
        }
        if let Some(device) = device {
            query = match default_device {
                Some(default_device) => query.filter(
                    episodes::device
                        .eq(device.to_owned())
                        .or(episodes::device.eq(default_device.to_owned())),
                ),
                None => query.filter(episodes::device.eq(device.to_owned())),
            };
        }
        if let Some(podcast) = podcast {
            query = query.filter(episodes::podcast.eq(podcast.to_owned()));
        }
        query
            .order_by(episodes::timestamp.desc())
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|rows| {
                rows.into_iter()
                    .map(|row| row.into_domain(listener))
                    .collect()
            })
            .map_err(Into::into)
    }

    fn find_last_played(
        &self,
        listener: &Listener,
        page: &LastPlayedPage,
    ) -> Result<Vec<Episode>, Self::Error> {
        let conn = &mut self.database.connection()?;
        let mut query = last_played(listener, page.in_progress)
            .order_by((episodes::timestamp.desc(), episodes::id.desc()))
            .limit(page.limit);
        if let Some(before) = page.before {
            query = query.filter(episodes::timestamp.lt(before));
        }
        let mut rows = query.load::<EpisodeRow>(conn)?;

        if let Some(last) = rows.last()
            && i64::try_from(rows.len()).unwrap_or(i64::MAX) >= page.limit
        {
            let same_time = last.timestamp;
            let loaded: Vec<String> = rows
                .iter()
                .filter(|row| row.timestamp == same_time)
                .map(|row| row.id.clone())
                .collect();
            rows.extend(
                last_played(listener, page.in_progress)
                    .filter(episodes::timestamp.eq(same_time))
                    .filter(episodes::id.ne_all(loaded))
                    .load::<EpisodeRow>(conn)?,
            );
        }
        Ok(rows
            .into_iter()
            .map(|row| row.into_domain(listener))
            .collect())
    }

    fn guids_with_actions(&self, listener: &Listener) -> Result<Vec<String>, Self::Error> {
        episodes::table
            .filter(episodes::user_id.eq(listener.id.to_string()))
            .filter(episodes::guid.is_not_null())
            // A play that never got going (e.g. the file failed to load) is
            // stored at position 0; it does not count as started.
            .filter(episodes::position.gt(0))
            .select(episodes::guid.assume_not_null())
            .distinct()
            .load::<String>(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn finished_guids(&self, listener: &Listener) -> Result<Vec<String>, Self::Error> {
        let actions = episodes::table
            .filter(episodes::user_id.eq(listener.id.to_string()))
            .filter(episodes::guid.is_not_null())
            .order_by(episodes::timestamp.asc())
            .select((
                episodes::guid.assume_not_null(),
                episodes::position,
                episodes::total,
            ))
            .load::<(String, Option<i32>, Option<i32>)>(&mut self.database.connection()?)?;
        // Oldest first, so the latest action of an episode is the one that stays.
        let latest: HashMap<String, (i32, Option<i32>)> = actions
            .into_iter()
            .map(|(guid, position, total)| (guid, (position.unwrap_or(0), total)))
            .collect();
        Ok(latest
            .into_iter()
            .filter(|(_, (position, total))| {
                *position > 0
                    && total
                        .filter(|total| *total > 0)
                        .is_none_or(|total| is_finished(*position, total))
            })
            .map(|(guid, _)| guid)
            .collect())
    }

    fn update_position(
        &self,
        id: Uuid,
        position: i32,
        timestamp: NaiveDateTime,
    ) -> Result<(), Self::Error> {
        update_position_on(&mut *self.database.connection()?, id, position, timestamp)
            .map_err(Into::into)
    }

    fn update_progress(
        &self,
        id: Uuid,
        position: i32,
        total: Option<i32>,
        timestamp: NaiveDateTime,
    ) -> Result<(), Self::Error> {
        update_progress_on(
            &mut *self.database.connection()?,
            id,
            position,
            total,
            timestamp,
        )
        .map_err(Into::into)
    }

    fn delete_by_user(&self, user_id: Uuid) -> Result<usize, Self::Error> {
        diesel::delete(episodes::table.filter(episodes::user_id.eq(user_id.to_string())))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn delete_by_podcast_feed(&self, podcast_feed: &str) -> Result<usize, Self::Error> {
        diesel::delete(episodes::table.filter(episodes::podcast.eq(podcast_feed)))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }
}
