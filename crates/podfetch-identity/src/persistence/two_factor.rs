use crate::domain::two_factor::{LoginSession, TwoFactor, TwoFactorRepository};
use chrono::NaiveDateTime;
use common_infrastructure::db::{DBType, Database, PersistenceError};
use diesel::prelude::{AsChangeset, Insertable, Queryable};
use diesel::{ExpressionMethods, OptionalExtension, QueryDsl, RunQueryDsl};
use uuid::Uuid;

diesel::table! {
    user_totp (user_id) {
        user_id -> Text,
        secret -> Text,
        enabled -> Bool,
        last_used_step -> BigInt,
        recovery_codes -> Text,
        created_at -> Timestamp,
    }
}

diesel::table! {
    login_sessions (token_hash) {
        token_hash -> Text,
        user_id -> Text,
        created_at -> Timestamp,
        last_used_at -> Timestamp,
    }
}

#[derive(Queryable, Insertable, AsChangeset, Clone)]
#[diesel(table_name = user_totp)]
struct TwoFactorEntity {
    user_id: String,
    secret: String,
    enabled: bool,
    last_used_step: i64,
    /// The hashes, one per line.
    recovery_codes: String,
    created_at: NaiveDateTime,
}

impl From<TwoFactorEntity> for TwoFactor {
    fn from(value: TwoFactorEntity) -> Self {
        Self {
            user_id: Uuid::parse_str(&value.user_id).expect("valid uuid in db"),
            secret: value.secret,
            enabled: value.enabled,
            last_used_step: value.last_used_step,
            recovery_codes: value
                .recovery_codes
                .lines()
                .filter(|line| !line.is_empty())
                .map(str::to_string)
                .collect(),
            created_at: value.created_at,
        }
    }
}

impl From<TwoFactor> for TwoFactorEntity {
    fn from(value: TwoFactor) -> Self {
        Self {
            user_id: value.user_id.to_string(),
            secret: value.secret,
            enabled: value.enabled,
            last_used_step: value.last_used_step,
            recovery_codes: value.recovery_codes.join("\n"),
            created_at: value.created_at,
        }
    }
}

#[derive(Queryable, Insertable, Clone)]
#[diesel(table_name = login_sessions)]
struct LoginSessionEntity {
    token_hash: String,
    user_id: String,
    created_at: NaiveDateTime,
    last_used_at: NaiveDateTime,
}

impl From<LoginSessionEntity> for LoginSession {
    fn from(value: LoginSessionEntity) -> Self {
        Self {
            token_hash: value.token_hash,
            user_id: Uuid::parse_str(&value.user_id).expect("valid uuid in db"),
            created_at: value.created_at,
            last_used_at: value.last_used_at,
        }
    }
}

/// Removes a user's two-factor setup and login sessions, inside the
/// transaction that deletes the user.
pub fn delete_for_user_on(conn: &mut DBType, user: &str) -> Result<(), diesel::result::Error> {
    diesel::delete(user_totp::table.filter(user_totp::user_id.eq(user))).execute(conn)?;
    diesel::delete(login_sessions::table.filter(login_sessions::user_id.eq(user))).execute(conn)?;
    Ok(())
}

pub struct DieselTwoFactorRepository {
    database: Database,
}

impl DieselTwoFactorRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl TwoFactorRepository for DieselTwoFactorRepository {
    type Error = PersistenceError;

    fn find(&self, user: Uuid) -> Result<Option<TwoFactor>, Self::Error> {
        user_totp::table
            .filter(user_totp::user_id.eq(user.to_string()))
            .first::<TwoFactorEntity>(&mut self.database.connection()?)
            .optional()
            .map(|found| found.map(Into::into))
            .map_err(Into::into)
    }

    fn enabled_user_ids(&self) -> Result<Vec<Uuid>, Self::Error> {
        let ids = user_totp::table
            .filter(user_totp::enabled.eq(true))
            .select(user_totp::user_id)
            .load::<String>(&mut self.database.connection()?)?;
        Ok(ids
            .iter()
            .filter_map(|id| Uuid::parse_str(id).ok())
            .collect())
    }

    fn save(&self, two_factor: TwoFactor) -> Result<(), Self::Error> {
        let entity = TwoFactorEntity::from(two_factor);
        let conn = &mut self.database.connection()?;
        let updated =
            diesel::update(user_totp::table.filter(user_totp::user_id.eq(&entity.user_id)))
                .set(&entity)
                .execute(conn)?;
        if updated == 0 {
            diesel::insert_into(user_totp::table)
                .values(&entity)
                .execute(conn)?;
        }
        Ok(())
    }

    fn delete(&self, user: Uuid) -> Result<(), Self::Error> {
        let mut conn = self.database.connection()?;
        delete_for_user_on(&mut conn, &user.to_string()).map_err(Into::into)
    }

    fn create_session(&self, session: LoginSession) -> Result<(), Self::Error> {
        diesel::insert_into(login_sessions::table)
            .values(LoginSessionEntity {
                token_hash: session.token_hash,
                user_id: session.user_id.to_string(),
                created_at: session.created_at,
                last_used_at: session.last_used_at,
            })
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn find_session(&self, token_hash: &str) -> Result<Option<LoginSession>, Self::Error> {
        login_sessions::table
            .filter(login_sessions::token_hash.eq(token_hash))
            .first::<LoginSessionEntity>(&mut self.database.connection()?)
            .optional()
            .map(|found| found.map(Into::into))
            .map_err(Into::into)
    }

    fn touch_session(&self, token_hash: &str, now: NaiveDateTime) -> Result<(), Self::Error> {
        diesel::update(login_sessions::table.filter(login_sessions::token_hash.eq(token_hash)))
            .set(login_sessions::last_used_at.eq(now))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn delete_session(&self, token_hash: &str) -> Result<(), Self::Error> {
        diesel::delete(login_sessions::table.filter(login_sessions::token_hash.eq(token_hash)))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn delete_sessions_idle_since(&self, cutoff: NaiveDateTime) -> Result<usize, Self::Error> {
        diesel::delete(login_sessions::table.filter(login_sessions::last_used_at.lt(cutoff)))
            .execute(&mut self.database.connection()?)
            .map_err(Into::into)
    }
}
