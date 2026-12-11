//! When each podcast's feed was last checked (`feed_checks`), so the
//! scheduler checks each podcast when its interval is up.

use chrono::{Duration, NaiveDateTime};
use common_infrastructure::db::{Database, PersistenceError};
use diesel::prelude::*;
use diesel::result::{DatabaseErrorKind, Error};

diesel::table! {
    feed_checks (podcast_id) {
        podcast_id -> Text,
        last_checked_at -> Timestamp,
    }
}

#[derive(Clone)]
pub struct FeedChecks {
    database: Database,
}

impl FeedChecks {
    pub fn new(database: Database) -> Self {
        Self { database }
    }

    /// Whether the podcast is due, i.e. last checked at least `interval` before
    /// `now` or never; if so it counts as checked at `now`. Taking the check
    /// and recording it is one step, so two servers sharing a database don't
    /// both check the same feed.
    pub fn take_if_due(
        &self,
        podcast_id: &str,
        interval: Duration,
        now: NaiveDateTime,
    ) -> Result<bool, PersistenceError> {
        let mut conn = self.database.connection()?;
        let taken = diesel::update(
            feed_checks::table
                .filter(feed_checks::podcast_id.eq(podcast_id))
                .filter(feed_checks::last_checked_at.le(now - interval)),
        )
        .set(feed_checks::last_checked_at.eq(now))
        .execute(&mut conn)?;
        if taken > 0 {
            return Ok(true);
        }
        let known = feed_checks::table
            .filter(feed_checks::podcast_id.eq(podcast_id))
            .count()
            .get_result::<i64>(&mut conn)?
            > 0;
        if known {
            return Ok(false);
        }
        insert(&mut conn, podcast_id, now)
    }

    /// Records a check at `now`, e.g. after a manual refresh, so the next
    /// scheduled one comes an interval later.
    pub fn record(&self, podcast_id: &str, now: NaiveDateTime) -> Result<(), PersistenceError> {
        let mut conn = self.database.connection()?;
        let updated =
            diesel::update(feed_checks::table.filter(feed_checks::podcast_id.eq(podcast_id)))
                .set(feed_checks::last_checked_at.eq(now))
                .execute(&mut conn)?;
        if updated == 0 {
            insert(&mut conn, podcast_id, now)?;
        }
        Ok(())
    }

    /// Forgets the podcast's checks, when it is removed.
    pub fn forget(&self, podcast_id: &str) -> Result<(), PersistenceError> {
        diesel::delete(feed_checks::table.filter(feed_checks::podcast_id.eq(podcast_id)))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    /// When the podcast's feed was last checked, if ever.
    pub fn last_checked(
        &self,
        podcast_id: &str,
    ) -> Result<Option<NaiveDateTime>, PersistenceError> {
        feed_checks::table
            .filter(feed_checks::podcast_id.eq(podcast_id))
            .select(feed_checks::last_checked_at)
            .first(&mut self.database.connection()?)
            .optional()
            .map_err(Into::into)
    }
}

/// Inserts the first check; false when another server got there first.
fn insert(
    conn: &mut common_infrastructure::db::DBType,
    podcast_id: &str,
    now: NaiveDateTime,
) -> Result<bool, PersistenceError> {
    match diesel::insert_into(feed_checks::table)
        .values((
            feed_checks::podcast_id.eq(podcast_id),
            feed_checks::last_checked_at.eq(now),
        ))
        .execute(conn)
    {
        Ok(_) => Ok(true),
        Err(Error::DatabaseError(DatabaseErrorKind::UniqueViolation, _)) => Ok(false),
        Err(error) => Err(error.into()),
    }
}
