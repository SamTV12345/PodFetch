//! The transcription service (an OpenAI-compatible Whisper API) this server
//! uses: set up in the UI, by environment variables, or a bit of both.

use common_infrastructure::config::{
    DEFAULT_TRANSCRIPTION_MODEL, DEFAULT_TRANSCRIPTION_TIMEOUT_SECONDS, TranscriptionConfig,
    TranscriptionEnvironment,
};
use common_infrastructure::error::{
    ApiError, CustomError, CustomErrorInner, ErrorSeverity, ErrorType,
};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Notify;

/// What an admin entered in the UI; `None` is not set.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct StoredBackend {
    pub base_url: Option<String>,
    pub api_key: Option<String>,
    pub model: Option<String>,
    pub timeout_seconds: Option<i32>,
}

pub trait StoredBackendRepository: Send + Sync {
    fn load(&self) -> Result<StoredBackend, CustomError>;
    fn save(&self, backend: &StoredBackend) -> Result<(), CustomError>;
}

/// The values in use, for the settings page. The API key never leaves the
/// server; the page only learns whether there is one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackendView {
    pub base_url: String,
    pub model: String,
    pub timeout_seconds: u32,
    pub has_api_key: bool,
    /// Values an environment variable sets; they can't be changed in the UI.
    pub base_url_fixed: bool,
    pub model_fixed: bool,
    pub timeout_fixed: bool,
    pub api_key_fixed: bool,
}

#[derive(Debug, Clone)]
pub struct BackendUpdate {
    /// Empty turns transcription off.
    pub base_url: String,
    /// Empty: the default model.
    pub model: String,
    pub timeout_seconds: u32,
    /// `None` keeps the stored key, an empty one removes it.
    pub api_key: Option<String>,
}

pub struct TranscriptionBackend {
    environment: TranscriptionEnvironment,
    repository: Arc<dyn StoredBackendRepository>,
    changed: Notify,
}

impl TranscriptionBackend {
    pub fn new(
        environment: TranscriptionEnvironment,
        repository: Arc<dyn StoredBackendRepository>,
    ) -> Self {
        Self {
            environment,
            repository,
            changed: Notify::new(),
        }
    }

    /// The service to use, or `None` while no address is set.
    pub fn current(&self) -> Result<Option<TranscriptionConfig>, CustomError> {
        let stored = self.repository.load()?;
        let environment = &self.environment;
        let Some(base_url) = environment.base_url.clone().or(stored.base_url) else {
            return Ok(None);
        };
        Ok(Some(TranscriptionConfig {
            base_url,
            api_key: environment.api_key.clone().or(stored.api_key),
            model: environment
                .model
                .clone()
                .or(stored.model)
                .unwrap_or_else(|| DEFAULT_TRANSCRIPTION_MODEL.to_string()),
            timeout: Duration::from_secs(u64::from(seconds(
                environment.timeout_seconds,
                stored.timeout_seconds,
            ))),
        }))
    }

    pub fn is_configured(&self) -> Result<bool, CustomError> {
        Ok(self.current()?.is_some())
    }

    /// Returns once there is a service to use.
    pub async fn wait_until_configured(&self) {
        loop {
            match self.is_configured() {
                Ok(true) => return,
                Ok(false) => {}
                Err(err) => tracing::error!("Could not read the transcription settings: {err}"),
            }
            self.changed.notified().await;
        }
    }

    pub fn view(&self) -> Result<BackendView, CustomError> {
        let stored = self.repository.load()?;
        let environment = &self.environment;
        Ok(BackendView {
            base_url: environment
                .base_url
                .clone()
                .or(stored.base_url)
                .unwrap_or_default(),
            model: environment
                .model
                .clone()
                .or(stored.model)
                .unwrap_or_else(|| DEFAULT_TRANSCRIPTION_MODEL.to_string()),
            timeout_seconds: seconds(environment.timeout_seconds, stored.timeout_seconds),
            has_api_key: environment.api_key.is_some() || stored.api_key.is_some(),
            base_url_fixed: environment.base_url.is_some(),
            model_fixed: environment.model.is_some(),
            timeout_fixed: environment.timeout_seconds.is_some(),
            api_key_fixed: environment.api_key.is_some(),
        })
    }

    /// Stores what the UI sent. Values an environment variable sets are left
    /// as they are stored, so they don't stick once the variable is gone.
    pub fn update(&self, update: BackendUpdate) -> Result<BackendView, ErrorType> {
        let mut stored = self.repository.load()?;
        if self.environment.base_url.is_none() {
            stored.base_url = base_url(&update.base_url)?;
        }
        if self.environment.model.is_none() {
            stored.model = filled(&update.model);
        }
        if self.environment.timeout_seconds.is_none() {
            stored.timeout_seconds = Some(timeout(update.timeout_seconds)?);
        }
        if self.environment.api_key.is_none()
            && let Some(api_key) = update.api_key
        {
            stored.api_key = filled(&api_key);
        }
        self.repository.save(&stored)?;
        self.changed.notify_one();
        Ok(self.view()?)
    }
}

fn seconds(environment: Option<u32>, stored: Option<i32>) -> u32 {
    environment
        .or_else(|| stored.and_then(|seconds| u32::try_from(seconds).ok()))
        .unwrap_or(DEFAULT_TRANSCRIPTION_TIMEOUT_SECONDS)
}

fn filled(value: &str) -> Option<String> {
    let value = value.trim();
    (!value.is_empty()).then(|| value.to_string())
}

fn base_url(value: &str) -> Result<Option<String>, ErrorType> {
    let Some(value) = filled(value) else {
        return Ok(None);
    };
    let is_http = reqwest::Url::parse(&value)
        .is_ok_and(|url| matches!(url.scheme(), "http" | "https") && url.has_host());
    if !is_http {
        return Err(ApiError::transcription_url_invalid().into());
    }
    Ok(Some(value.trim_end_matches('/').to_string()))
}

fn timeout(seconds: u32) -> Result<i32, ErrorType> {
    i32::try_from(seconds)
        .ok()
        .filter(|seconds| *seconds > 0)
        .ok_or_else(|| {
            CustomError::from(CustomErrorInner::BadRequest(
                "the time limit must be at least one second".to_string(),
                ErrorSeverity::Info,
            ))
            .into()
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[derive(Default)]
    struct Memory(Mutex<StoredBackend>);

    impl StoredBackendRepository for Memory {
        fn load(&self) -> Result<StoredBackend, CustomError> {
            Ok(self.0.lock().unwrap().clone())
        }
        fn save(&self, backend: &StoredBackend) -> Result<(), CustomError> {
            *self.0.lock().unwrap() = backend.clone();
            Ok(())
        }
    }

    fn backend(environment: TranscriptionEnvironment) -> (TranscriptionBackend, Arc<Memory>) {
        let memory = Arc::new(Memory::default());
        (
            TranscriptionBackend::new(environment, memory.clone()),
            memory,
        )
    }

    fn entered() -> BackendUpdate {
        BackendUpdate {
            base_url: " http://speaches:8000/ ".to_string(),
            model: "small".to_string(),
            timeout_seconds: 7200,
            api_key: Some("secret".to_string()),
        }
    }

    fn save(backend: &TranscriptionBackend, update: BackendUpdate) -> BackendView {
        let Ok(view) = backend.update(update) else {
            panic!("the update must be accepted");
        };
        view
    }

    #[test]
    fn without_an_address_there_is_no_service() {
        let (backend, _) = backend(TranscriptionEnvironment {
            model: Some("small".to_string()),
            ..Default::default()
        });
        assert!(backend.current().unwrap().is_none());
    }

    #[test]
    fn what_was_entered_is_used_and_an_empty_address_turns_it_off() {
        let (backend, _) = backend(TranscriptionEnvironment::default());
        save(&backend, entered());

        let current = backend.current().unwrap().unwrap();
        assert_eq!(current.base_url, "http://speaches:8000");
        assert_eq!(current.model, "small");
        assert_eq!(current.timeout, Duration::from_secs(7200));
        assert_eq!(current.api_key.as_deref(), Some("secret"));

        save(
            &backend,
            BackendUpdate {
                base_url: String::new(),
                ..entered()
            },
        );
        assert!(backend.current().unwrap().is_none());
    }

    #[test]
    fn environment_variables_win_and_what_is_stored_stays() {
        let (backend, memory) = backend(TranscriptionEnvironment {
            base_url: Some("http://from-env".to_string()),
            api_key: Some("env-key".to_string()),
            ..Default::default()
        });
        let view = save(&backend, entered());

        assert_eq!(view.base_url, "http://from-env");
        assert!(view.base_url_fixed && view.api_key_fixed);
        assert!(!view.model_fixed && !view.timeout_fixed);
        let current = backend.current().unwrap().unwrap();
        assert_eq!(current.api_key.as_deref(), Some("env-key"));
        assert_eq!(current.model, "small");
        let stored = memory.load().unwrap();
        assert_eq!((stored.base_url, stored.api_key), (None, None));
    }

    #[test]
    fn the_key_is_kept_until_it_is_replaced_or_removed() {
        let (backend, _) = backend(TranscriptionEnvironment::default());
        let update = |api_key: Option<&str>| {
            save(
                &backend,
                BackendUpdate {
                    api_key: api_key.map(ToString::to_string),
                    ..entered()
                },
            );
            backend.current().unwrap().unwrap().api_key
        };
        assert_eq!(update(Some("one")).as_deref(), Some("one"));
        assert_eq!(update(None).as_deref(), Some("one"));
        assert_eq!(update(Some("two")).as_deref(), Some("two"));
        assert_eq!(update(Some("")), None);
    }

    #[test]
    fn an_unusable_address_or_time_limit_changes_nothing() {
        let (backend, memory) = backend(TranscriptionEnvironment::default());
        for base_url in ["speaches:8000", "file:///etc/passwd", "not a url"] {
            let update = BackendUpdate {
                base_url: base_url.to_string(),
                ..entered()
            };
            assert!(backend.update(update).is_err(), "{base_url}");
        }
        let no_time = BackendUpdate {
            timeout_seconds: 0,
            ..entered()
        };
        assert!(backend.update(no_time).is_err());
        assert_eq!(memory.load().unwrap(), StoredBackend::default());
    }

    #[tokio::test]
    async fn setting_an_address_wakes_who_waits_for_it() {
        let (backend, _) = backend(TranscriptionEnvironment::default());
        let backend = Arc::new(backend);
        let waiting = tokio::spawn({
            let backend = backend.clone();
            async move { backend.wait_until_configured().await }
        });
        tokio::task::yield_now().await;
        assert!(!waiting.is_finished());

        save(&backend, entered());
        tokio::time::timeout(Duration::from_secs(5), waiting)
            .await
            .expect("must wake up")
            .unwrap();
    }
}
