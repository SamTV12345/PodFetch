use crate::domain::user::User;
use crate::domain::user_admin::{ManagedUser, UserAdminRepository};
use crate::role::{Role, STANDARD_USER, STANDARD_USER_ID};
use common_infrastructure::config::EnvironmentService;
use common_infrastructure::error::ErrorSeverity::{Debug, Warning};
use common_infrastructure::error::{CustomError, CustomErrorInner};
use std::sync::Arc;
use uuid::Uuid;

/// The second factor: with it on, the password alone opens nothing.
pub trait SecondFactor: Send + Sync {
    fn is_enabled(&self, user_id: Uuid) -> Result<bool, CustomError>;
    /// Whether `token` is a live login session of the user.
    fn accepts_session(&self, user_id: Uuid, token: &str) -> Result<bool, CustomError>;
}

#[derive(Clone)]
pub struct UserAuthService {
    repository: Arc<dyn UserAdminRepository<Error = CustomError>>,
    environment: Arc<EnvironmentService>,
    second_factor: Option<Arc<dyn SecondFactor>>,
}

impl UserAuthService {
    pub fn new(
        repository: Arc<dyn UserAdminRepository<Error = CustomError>>,
        environment: Arc<EnvironmentService>,
    ) -> Self {
        Self {
            repository,
            environment,
            second_factor: None,
        }
    }

    /// Asks for the second factor of users who turned it on.
    pub fn with_second_factor(mut self, second_factor: Arc<dyn SecondFactor>) -> Self {
        self.second_factor = Some(second_factor);
        self
    }

    /// Whether the user turned two-factor login on.
    pub fn has_second_factor(&self, user: &User) -> Result<bool, CustomError> {
        match &self.second_factor {
            Some(second_factor) => second_factor.is_enabled(user.id),
            None => Ok(false),
        }
    }

    /// Checks what a client sends as the password. Without two-factor that is
    /// the password. With it, the password alone is refused: clients send the
    /// token of a login made with password and code, and sync apps that
    /// cannot ask for a code (gPodder, Audiobookshelf) send the API key.
    pub fn verify_secret(&self, user: &User, secret: &str) -> Result<bool, CustomError> {
        if secret.is_empty() {
            return Ok(false);
        }
        if let Some(second_factor) = &self.second_factor
            && second_factor.is_enabled(user.id)?
        {
            let api_key_matches = user
                .api_key
                .as_deref()
                .is_some_and(|key| !key.is_empty() && key == secret);
            return Ok(api_key_matches || second_factor.accepts_session(user.id, secret)?);
        }
        Ok(user
            .password
            .as_deref()
            .is_some_and(|stored| stored == sha256::digest(secret)))
    }

    pub fn find_by_username(&self, username: &str) -> Result<User, CustomError> {
        if let Some(admin_username) = &self.environment.username
            && admin_username == username
        {
            return self.ensure_admin_user();
        }

        self.repository
            .find_by_username(username)?
            .ok_or_else(|| CustomError::from(CustomErrorInner::NotFound(Debug)))
    }

    pub fn create_user(
        &self,
        username: String,
        role: String,
        password: Option<String>,
        explicit_consent: bool,
    ) -> Result<User, CustomError> {
        if let Some(admin_username) = &self.environment.username
            && admin_username == &username
        {
            return Err(CustomErrorInner::Forbidden(Warning).into());
        }

        self.repository.create(ManagedUser {
            id: uuid::Uuid::now_v7(),
            username,
            role,
            password,
            explicit_consent,
            created_at: chrono::Utc::now().naive_utc(),
            api_key: None,
            country: None,
            language: None,
        })
    }

    /// Checks a username and local password (or, with two-factor on, the
    /// API key or a login session token; see [`Self::verify_secret`]).
    /// Users without a local password
    /// (OIDC or proxy login) cannot authenticate this way. Every failure is
    /// `Forbidden`, so callers cannot tell unknown users from wrong
    /// passwords.
    pub fn authenticate(&self, username: &str, password: &str) -> Result<User, CustomError> {
        let forbidden = || CustomError::from(CustomErrorInner::Forbidden(Warning));
        let user = self.find_by_username(username).map_err(|_| forbidden())?;
        if user.password.is_none() {
            tracing::warn!("login: user '{username}' has no local password (likely OIDC/proxy)");
            return Err(forbidden());
        }
        if !self.verify_secret(&user, password)? {
            tracing::warn!("login: password mismatch for user '{username}'");
            return Err(forbidden());
        }
        Ok(user)
    }

    /// Replaces the user's api key with a new one.
    pub fn rotate_api_key(&self, mut user: User) -> Result<User, CustomError> {
        user.api_key = Some(Uuid::new_v4().simple().to_string());
        self.repository.update(user)
    }

    /// Generates and persists an api_key for users that don't have one yet.
    /// Users that already have a key are returned untouched, without a write.
    pub fn ensure_api_key(&self, mut user: User) -> Result<User, CustomError> {
        if user.api_key.as_deref().is_some_and(|k| !k.is_empty()) {
            return Ok(user);
        }
        user.api_key = Some(Uuid::new_v4().simple().to_string());
        self.repository.update(user)
    }

    pub fn find_by_api_key(&self, api_key: &str) -> Result<Option<User>, CustomError> {
        if api_key.is_empty() {
            return Ok(None);
        }

        if let Some(admin_api_key) = &self.environment.api_key_admin
            && !admin_api_key.is_empty()
            && admin_api_key == api_key
        {
            return self.ensure_admin_user().map(Some);
        }

        self.repository.find_by_api_key(api_key)
    }

    pub fn is_api_key_valid(&self, api_key: &str) -> bool {
        self.find_by_api_key(api_key)
            .is_ok_and(|user| user.is_some())
    }

    pub fn configured_admin_user(&self) -> User {
        User {
            id: STANDARD_USER_ID,
            username: self
                .environment
                .username
                .clone()
                .unwrap_or_else(|| STANDARD_USER.to_string()),
            role: Role::Admin.to_string(),
            password: self.environment.password.clone(),
            explicit_consent: true,
            created_at: Default::default(),
            api_key: self.environment.api_key_admin.clone(),
            country: None,
            language: None,
        }
    }

    pub fn ensure_admin_user(&self) -> Result<User, CustomError> {
        let Some(admin_username) = &self.environment.username else {
            return Ok(self.read_only_admin_user());
        };

        if let Some(user) = self.repository.find_by_username(admin_username)? {
            return Ok(user);
        }

        self.repository.create(ManagedUser {
            id: uuid::Uuid::now_v7(),
            username: admin_username.clone(),
            role: Role::Admin.to_string(),
            password: self.environment.password.clone(),
            explicit_consent: true,
            created_at: chrono::Utc::now().naive_utc(),
            api_key: self.environment.api_key_admin.clone(),
            country: None,
            language: None,
        })
    }

    /// Persist the synthetic standard user so foreign keys that reference it
    /// resolve to a real row.
    ///
    /// When no named admin `USERNAME` is configured, every request is attributed
    /// to the in-memory [`Self::read_only_admin_user`] (id [`STANDARD_USER_ID`]).
    /// That user is never written to the `users` table, so any write keyed on it
    /// (`filters.user_id`, `podcasts.added_by`, …) fails the
    /// `REFERENCES users(id)` constraint. Seeding the row once at startup keeps
    /// the constraint intact while making the reference valid.
    ///
    /// No-op when a named admin username is configured, since the requester is
    /// then a real database user rather than the standard user.
    pub fn ensure_standard_user_present(&self) -> Result<(), CustomError> {
        if self.environment.username.is_some() {
            return Ok(());
        }

        self.repository.ensure_with_id(ManagedUser {
            id: STANDARD_USER_ID,
            username: STANDARD_USER.to_string(),
            role: Role::Admin.to_string(),
            password: None,
            explicit_consent: true,
            created_at: chrono::Utc::now().naive_utc(),
            api_key: self.environment.api_key_admin.clone(),
            country: None,
            language: None,
        })?;
        Ok(())
    }

    pub fn read_only_admin_user(&self) -> User {
        User {
            id: STANDARD_USER_ID,
            username: STANDARD_USER.to_string(),
            role: Role::Admin.to_string(),
            password: None,
            explicit_consent: true,
            created_at: Default::default(),
            api_key: self.environment.api_key_admin.clone(),
            country: None,
            language: None,
        }
    }
}
