use crate::domain::two_factor::{
    LoginSession, RECOVERY_CODE_COUNT, SESSION_IDLE_DAYS, TwoFactor, TwoFactorRepository,
    new_recovery_code, new_secret, new_token, otpauth_url, recovery_code_hash, verify_code,
};
use crate::services::user_auth::service::SecondFactor;
use chrono::{Duration, NaiveDateTime, Utc};
use common_infrastructure::error::ErrorSeverity::{Info, Warning};
use common_infrastructure::error::{CustomError, CustomErrorInner};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration as StdDuration, Instant};
use uuid::Uuid;

/// Wrong codes allowed per user within [`FAILURE_WINDOW`] before codes are
/// refused for the rest of it. Six digits are a million guesses; five per
/// quarter hour make guessing hopeless.
const MAX_FAILURES: usize = 5;
const FAILURE_WINDOW: StdDuration = StdDuration::from_secs(15 * 60);
/// How often a session's last use is written back, at most.
const TOUCH_INTERVAL_MINUTES: i64 = 60;

/// What an authenticator app needs to add the account.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TwoFactorSetup {
    pub secret: String,
    pub otpauth_url: String,
}

/// Whether a user has two-factor on, and how many recovery codes are left.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TwoFactorStatus {
    pub enabled: bool,
    pub recovery_codes_left: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CodeCheck {
    Valid,
    Invalid,
    /// Too many wrong codes lately; try again later.
    TooManyAttempts,
}

pub struct TwoFactorService {
    repository: Arc<dyn TwoFactorRepository<Error = CustomError>>,
    failures: Mutex<HashMap<Uuid, Vec<Instant>>>,
    /// Who has two-factor on, loaded at startup, so the check on every
    /// request costs nothing for everyone else. `None` if it could not be
    /// loaded: then every check asks the database.
    enabled_users: RwLock<Option<HashSet<Uuid>>>,
}

impl TwoFactorService {
    pub fn new(repository: Arc<dyn TwoFactorRepository<Error = CustomError>>) -> Self {
        let enabled_users = match repository.enabled_user_ids() {
            Ok(ids) => Some(ids.into_iter().collect()),
            Err(error) => {
                tracing::warn!("could not load who has two-factor login on: {error}");
                None
            }
        };
        Self {
            repository,
            failures: Mutex::new(HashMap::new()),
            enabled_users: RwLock::new(enabled_users),
        }
    }

    /// Whether the user has two-factor on. Free for users without it; for
    /// users with it, the database confirms, so a reset from the command
    /// line takes effect at once.
    pub fn is_enabled(&self, user_id: Uuid) -> Result<bool, CustomError> {
        let maybe = self
            .enabled_users
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .as_ref()
            .is_none_or(|enabled| enabled.contains(&user_id));
        if !maybe {
            return Ok(false);
        }
        let enabled = self.status(user_id)?.enabled;
        if !enabled {
            self.remember(user_id, false);
        }
        Ok(enabled)
    }

    fn remember(&self, user_id: Uuid, enabled: bool) {
        let mut users = self
            .enabled_users
            .write()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(users) = users.as_mut() {
            if enabled {
                users.insert(user_id);
            } else {
                users.remove(&user_id);
            }
        }
    }

    pub fn status(&self, user_id: Uuid) -> Result<TwoFactorStatus, CustomError> {
        Ok(match self.repository.find(user_id)? {
            Some(found) if found.enabled => TwoFactorStatus {
                enabled: true,
                recovery_codes_left: found.recovery_codes.len(),
            },
            _ => TwoFactorStatus {
                enabled: false,
                recovery_codes_left: 0,
            },
        })
    }

    /// A new secret for the user's authenticator app. Login asks for codes
    /// only once [`Self::enable`] saw a correct one.
    pub fn begin_setup(
        &self,
        user_id: Uuid,
        username: &str,
    ) -> Result<TwoFactorSetup, CustomError> {
        if self.status(user_id)?.enabled {
            return Err(CustomErrorInner::Conflict(
                "Two-factor login is already on".to_string(),
                Info,
            )
            .into());
        }
        let secret = new_secret();
        self.repository.save(TwoFactor {
            user_id,
            secret: secret.clone(),
            enabled: false,
            last_used_step: 0,
            recovery_codes: Vec::new(),
            created_at: Utc::now().naive_utc(),
        })?;
        Ok(TwoFactorSetup {
            otpauth_url: otpauth_url("PodFetch", username, &secret),
            secret,
        })
    }

    /// Turns two-factor on once the app shows the right code; returns the
    /// recovery codes, which are never shown again.
    pub fn enable(&self, user_id: Uuid, code: &str) -> Result<Vec<String>, CustomError> {
        let pending = self
            .repository
            .find(user_id)?
            .filter(|found| !found.enabled)
            .ok_or_else(|| bad_request("Start the setup first"))?;
        let Some(step) = Self::totp_step(&pending, code) else {
            return Err(bad_request("The code is not right"));
        };
        let codes: Vec<String> = (0..RECOVERY_CODE_COUNT)
            .map(|_| new_recovery_code())
            .collect();
        self.repository.save(TwoFactor {
            enabled: true,
            last_used_step: step,
            recovery_codes: codes.iter().map(|code| recovery_code_hash(code)).collect(),
            ..pending
        })?;
        self.remember(user_id, true);
        Ok(codes)
    }

    /// Turns two-factor off, with a code or a recovery code as proof. Ends
    /// the user's login sessions; they log in with their password again.
    pub fn disable(&self, user_id: Uuid, code: &str) -> Result<(), CustomError> {
        match self.check_code(user_id, code)? {
            CodeCheck::Valid => {
                self.repository.delete(user_id)?;
                self.remember(user_id, false);
                Ok(())
            }
            CodeCheck::Invalid => Err(bad_request("The code is not right")),
            CodeCheck::TooManyAttempts => Err(too_many_attempts()),
        }
    }

    /// Turns two-factor off without a code: for admins helping a user who
    /// lost their phone, and for the command line.
    pub fn reset(&self, user_id: Uuid) -> Result<(), CustomError> {
        self.repository.delete(user_id)?;
        self.remember(user_id, false);
        Ok(())
    }

    /// New recovery codes in place of the old ones, with a code as proof.
    pub fn regenerate_recovery_codes(
        &self,
        user_id: Uuid,
        code: &str,
    ) -> Result<Vec<String>, CustomError> {
        match self.check_code(user_id, code)? {
            CodeCheck::Valid => {}
            CodeCheck::Invalid => return Err(bad_request("The code is not right")),
            CodeCheck::TooManyAttempts => return Err(too_many_attempts()),
        }
        let found = self
            .repository
            .find(user_id)?
            .ok_or_else(|| bad_request("Two-factor login is off"))?;
        let codes: Vec<String> = (0..RECOVERY_CODE_COUNT)
            .map(|_| new_recovery_code())
            .collect();
        self.repository.save(TwoFactor {
            recovery_codes: codes.iter().map(|code| recovery_code_hash(code)).collect(),
            ..found
        })?;
        Ok(codes)
    }

    /// Checks a code from the app, or a recovery code (which is then used
    /// up), for a user with two-factor on.
    pub fn check_code(&self, user_id: Uuid, code: &str) -> Result<CodeCheck, CustomError> {
        if self.recent_failures(user_id) >= MAX_FAILURES {
            return Ok(CodeCheck::TooManyAttempts);
        }
        let Some(found) = self.repository.find(user_id)?.filter(|found| found.enabled) else {
            return Ok(CodeCheck::Invalid);
        };
        if let Some(step) = Self::totp_step(&found, code) {
            self.repository.save(TwoFactor {
                last_used_step: step,
                ..found
            })?;
            return Ok(CodeCheck::Valid);
        }
        let hash = recovery_code_hash(code);
        if found.recovery_codes.contains(&hash) {
            let recovery_codes = found
                .recovery_codes
                .iter()
                .filter(|stored| **stored != hash)
                .cloned()
                .collect();
            self.repository.save(TwoFactor {
                recovery_codes,
                ..found
            })?;
            return Ok(CodeCheck::Valid);
        }
        self.record_failure(user_id);
        Ok(CodeCheck::Invalid)
    }

    /// A new login session; the returned token stands in for the password.
    pub fn create_session(&self, user_id: Uuid) -> Result<String, CustomError> {
        let token = new_token(32);
        let now = Utc::now().naive_utc();
        self.repository.create_session(LoginSession {
            token_hash: sha256::digest(&token),
            user_id,
            created_at: now,
            last_used_at: now,
        })?;
        Ok(token)
    }

    pub fn end_session(&self, token: &str) -> Result<(), CustomError> {
        self.repository.delete_session(&sha256::digest(token))
    }

    /// Whether `token` is a live login session of the user.
    pub fn session_belongs_to(&self, user_id: Uuid, token: &str) -> Result<bool, CustomError> {
        self.session_belongs_to_at(user_id, token, Utc::now().naive_utc())
    }

    fn session_belongs_to_at(
        &self,
        user_id: Uuid,
        token: &str,
        now: NaiveDateTime,
    ) -> Result<bool, CustomError> {
        let hash = sha256::digest(token);
        let Some(session) = self.repository.find_session(&hash)? else {
            return Ok(false);
        };
        if session.user_id != user_id {
            return Ok(false);
        }
        if session.last_used_at < now - Duration::days(SESSION_IDLE_DAYS) {
            self.repository.delete_session(&hash)?;
            return Ok(false);
        }
        if session.last_used_at < now - Duration::minutes(TOUCH_INTERVAL_MINUTES) {
            self.repository.touch_session(&hash, now)?;
        }
        Ok(true)
    }

    /// Removes sessions nobody used for [`SESSION_IDLE_DAYS`].
    pub fn cleanup_sessions(&self) -> Result<usize, CustomError> {
        self.repository
            .delete_sessions_idle_since(Utc::now().naive_utc() - Duration::days(SESSION_IDLE_DAYS))
    }

    fn totp_step(two_factor: &TwoFactor, code: &str) -> Option<i64> {
        verify_code(
            &two_factor.secret,
            code,
            Utc::now().timestamp(),
            two_factor.last_used_step,
        )
    }

    fn recent_failures(&self, user_id: Uuid) -> usize {
        let mut failures = self
            .failures
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let Some(times) = failures.get_mut(&user_id) else {
            return 0;
        };
        times.retain(|time| time.elapsed() < FAILURE_WINDOW);
        times.len()
    }

    fn record_failure(&self, user_id: Uuid) {
        let mut failures = self
            .failures
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        failures.entry(user_id).or_default().push(Instant::now());
    }
}

impl SecondFactor for TwoFactorService {
    fn is_enabled(&self, user_id: Uuid) -> Result<bool, CustomError> {
        TwoFactorService::is_enabled(self, user_id)
    }

    fn accepts_session(&self, user_id: Uuid, token: &str) -> Result<bool, CustomError> {
        self.session_belongs_to(user_id, token)
    }
}

fn bad_request(message: &str) -> CustomError {
    CustomErrorInner::BadRequest(message.to_string(), Info).into()
}

fn too_many_attempts() -> CustomError {
    CustomErrorInner::BadRequest(
        "Too many wrong codes, please wait a few minutes".to_string(),
        Warning,
    )
    .into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::two_factor::{STEP_SECONDS, code_at_step};

    #[derive(Default)]
    struct Memory {
        rows: Mutex<HashMap<Uuid, TwoFactor>>,
        sessions: Mutex<HashMap<String, LoginSession>>,
    }

    impl TwoFactorRepository for Memory {
        type Error = CustomError;
        fn find(&self, user_id: Uuid) -> Result<Option<TwoFactor>, CustomError> {
            Ok(self.rows.lock().unwrap().get(&user_id).cloned())
        }
        fn enabled_user_ids(&self) -> Result<Vec<Uuid>, CustomError> {
            Ok(self
                .rows
                .lock()
                .unwrap()
                .values()
                .filter(|row| row.enabled)
                .map(|row| row.user_id)
                .collect())
        }
        fn save(&self, two_factor: TwoFactor) -> Result<(), CustomError> {
            self.rows
                .lock()
                .unwrap()
                .insert(two_factor.user_id, two_factor);
            Ok(())
        }
        fn delete(&self, user_id: Uuid) -> Result<(), CustomError> {
            self.rows.lock().unwrap().remove(&user_id);
            self.sessions
                .lock()
                .unwrap()
                .retain(|_, session| session.user_id != user_id);
            Ok(())
        }
        fn create_session(&self, session: LoginSession) -> Result<(), CustomError> {
            self.sessions
                .lock()
                .unwrap()
                .insert(session.token_hash.clone(), session);
            Ok(())
        }
        fn find_session(&self, token_hash: &str) -> Result<Option<LoginSession>, CustomError> {
            Ok(self.sessions.lock().unwrap().get(token_hash).cloned())
        }
        fn touch_session(&self, token_hash: &str, now: NaiveDateTime) -> Result<(), CustomError> {
            if let Some(session) = self.sessions.lock().unwrap().get_mut(token_hash) {
                session.last_used_at = now;
            }
            Ok(())
        }
        fn delete_session(&self, token_hash: &str) -> Result<(), CustomError> {
            self.sessions.lock().unwrap().remove(token_hash);
            Ok(())
        }
        fn delete_sessions_idle_since(&self, cutoff: NaiveDateTime) -> Result<usize, CustomError> {
            let mut sessions = self.sessions.lock().unwrap();
            let before = sessions.len();
            sessions.retain(|_, session| session.last_used_at >= cutoff);
            Ok(before - sessions.len())
        }
    }

    fn current_code(secret: &str) -> String {
        code_at_step(secret, Utc::now().timestamp() / STEP_SECONDS).unwrap()
    }

    fn enabled_service() -> (TwoFactorService, Uuid, String, Vec<String>) {
        let service = TwoFactorService::new(Arc::new(Memory::default()));
        let user = Uuid::now_v7();
        let setup = service.begin_setup(user, "alex").unwrap();
        // Enabling uses the current code up; later checks need a fresh step.
        let codes = service.enable(user, &current_code(&setup.secret)).unwrap();
        (service, user, setup.secret, codes)
    }

    #[test]
    fn setup_turns_on_only_with_the_right_code() {
        let service = TwoFactorService::new(Arc::new(Memory::default()));
        let user = Uuid::now_v7();
        let setup = service.begin_setup(user, "alex").unwrap();
        assert!(setup.otpauth_url.contains(&setup.secret));
        assert!(!service.status(user).unwrap().enabled);
        assert!(service.enable(user, "000000").is_err() || current_code(&setup.secret) == "000000");

        let codes = service.enable(user, &current_code(&setup.secret)).unwrap();
        assert_eq!(codes.len(), RECOVERY_CODE_COUNT);
        assert_eq!(
            service.status(user).unwrap(),
            TwoFactorStatus {
                enabled: true,
                recovery_codes_left: RECOVERY_CODE_COUNT
            }
        );
        assert!(service.begin_setup(user, "alex").is_err());
    }

    #[test]
    fn a_code_works_once_and_recovery_codes_are_used_up() {
        let (service, user, secret, codes) = enabled_service();
        // The code that turned two-factor on is spent.
        assert_eq!(
            service.check_code(user, &current_code(&secret)).unwrap(),
            CodeCheck::Invalid
        );

        assert_eq!(
            service.check_code(user, &codes[0]).unwrap(),
            CodeCheck::Valid
        );
        assert_eq!(
            service.check_code(user, &codes[0]).unwrap(),
            CodeCheck::Invalid
        );
        assert_eq!(
            service.status(user).unwrap().recovery_codes_left,
            RECOVERY_CODE_COUNT - 1
        );
    }

    #[test]
    fn stops_checking_after_too_many_wrong_codes() {
        let (service, user, _, codes) = enabled_service();
        for _ in 0..MAX_FAILURES {
            assert_eq!(
                service.check_code(user, "nope").unwrap(),
                CodeCheck::Invalid
            );
        }
        assert_eq!(
            service.check_code(user, &codes[1]).unwrap(),
            CodeCheck::TooManyAttempts
        );
    }

    #[test]
    fn sessions_belong_to_their_user_and_expire_when_idle() {
        let (service, user, _, _) = enabled_service();
        let token = service.create_session(user).unwrap();
        assert!(service.session_belongs_to(user, &token).unwrap());
        assert!(!service.session_belongs_to(Uuid::now_v7(), &token).unwrap());
        assert!(!service.session_belongs_to(user, "made-up").unwrap());

        let later = Utc::now().naive_utc() + Duration::days(SESSION_IDLE_DAYS + 1);
        assert!(!service.session_belongs_to_at(user, &token, later).unwrap());
        // Expired sessions are gone for good.
        assert!(!service.session_belongs_to(user, &token).unwrap());
    }

    #[test]
    fn sees_a_reset_made_elsewhere_and_skips_the_database_for_users_without_it() {
        let repository = Arc::new(Memory::default());
        let user = Uuid::now_v7();
        let first = TwoFactorService::new(repository.clone());
        let setup = first.begin_setup(user, "alex").unwrap();
        first.enable(user, &current_code(&setup.secret)).unwrap();

        // Another process (the command line) starts with the user enabled and resets it.
        let other = TwoFactorService::new(repository.clone());
        assert!(other.is_enabled(user).unwrap());
        TwoFactorService::new(repository).reset(user).unwrap();
        assert!(!first.is_enabled(user).unwrap());
        assert!(!first.is_enabled(Uuid::now_v7()).unwrap());
    }

    #[test]
    fn disabling_ends_the_sessions() {
        let (service, user, _, codes) = enabled_service();
        let token = service.create_session(user).unwrap();
        assert!(service.disable(user, "wrong").is_err());
        assert!(service.is_enabled(user).unwrap());
        service.disable(user, &codes[2]).unwrap();
        assert!(!service.status(user).unwrap().enabled);
        assert!(!service.is_enabled(user).unwrap());
        assert!(!service.session_belongs_to(user, &token).unwrap());
    }
}
