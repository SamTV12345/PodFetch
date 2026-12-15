use chrono::{NaiveDateTime, TimeDelta, Utc};
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub username: String,
    pub user_id: Uuid,
    pub session_id: String,
    pub expires: NaiveDateTime,
}

impl Session {
    pub fn new(username: String, user_id: Uuid) -> Self {
        Self {
            username,
            user_id,
            session_id: Uuid::new_v4().to_string(),
            expires: (Utc::now() + TimeDelta::hours(24)).naive_utc(),
        }
    }
}

pub trait SessionRepository: Send + Sync {
    type Error;

    fn create(&self, session: Session) -> Result<Session, Self::Error>;
    fn find_by_session_id(&self, session_id: &str) -> Result<Option<Session>, Self::Error>;
    fn delete_by_user_id(&self, user_id: Uuid) -> Result<usize, Self::Error>;
    fn cleanup_expired(&self, now: NaiveDateTime) -> Result<usize, Self::Error>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_session_expires_in_a_day() {
        let before = Utc::now().naive_utc();
        let session = Session::new("alice".to_string(), Uuid::new_v4());
        let after = Utc::now().naive_utc();

        assert!(session.expires >= before + TimeDelta::hours(24));
        assert!(session.expires <= after + TimeDelta::hours(24));
    }
}
