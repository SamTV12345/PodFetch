use s3::creds::Credentials;
use s3::error::S3Error;
use s3::{Bucket, Region};
use serde::{Deserialize, Serialize};
use std::env;
use std::env::var;
use std::fmt::{Display, Formatter};
use utoipa::ToSchema;

pub const TELEGRAM_BOT_TOKEN: &str = "TELEGRAM_BOT_TOKEN";
pub const TELEGRAM_BOT_CHAT_ID: &str = "TELEGRAM_BOT_CHAT_ID";
pub const TELEGRAM_API_ENABLED: &str = "TELEGRAM_API_ENABLED";
pub const PODFETCH_FOLDER: &str = "PODFETCH_FOLDER";
pub const DEFAULT_PODFETCH_FOLDER: &str = "podcasts";
pub const FILE_HANDLER: &str = "FILE_HANDLER";
pub const OIDC_AUTH: &str = "OIDC_AUTH";
pub const OIDC_REDIRECT_URI: &str = "OIDC_REDIRECT_URI";
pub const OIDC_AUTHORITY: &str = "OIDC_AUTHORITY";
pub const OIDC_CLIENT_ID: &str = "OIDC_CLIENT_ID";
pub const OIDC_SCOPE: &str = "OIDC_SCOPE";
pub const BASIC_AUTH: &str = "BASIC_AUTH";
pub const USERNAME: &str = "USERNAME";
pub const PASSWORD: &str = "PASSWORD";
pub const API_KEY: &str = "API_KEY";
pub const SUB_DIRECTORY: &str = "SUB_DIRECTORY";
pub const PORT: &str = "PORT";
pub const DEFAULT_PORT: u16 = 8000;
pub const POLLING_INTERVAL: &str = "POLLING_INTERVAL";
pub const PODINDEX_API_KEY: &str = "PODINDEX_API_KEY";
pub const PODINDEX_API_SECRET: &str = "PODINDEX_API_SECRET";
pub const GPODDER_INTEGRATION_ENABLED: &str = "GPODDER_INTEGRATION_ENABLED";
pub const AUDIOBOOKSHELF_INTEGRATION_ENABLED: &str = "AUDIOBOOKSHELF_INTEGRATION_ENABLED";
pub const MOPIDY_INTEGRATION_ENABLED: &str = "MOPIDY_INTEGRATION_ENABLED";
pub const AUDIOBOOKSHELF_DATA_DIR: &str = "AUDIOBOOKSHELF_DATA_DIR";
pub const AUDIOBOOKSHELF_HLS_CACHE_MAX_MB: &str = "AUDIOBOOKSHELF_HLS_CACHE_MAX_MB";
pub const AUDIOBOOKSHELF_TRANSCODER_MAX_CONCURRENT: &str =
    "AUDIOBOOKSHELF_TRANSCODER_MAX_CONCURRENT";
pub const AUDIOBOOKSHELF_ROTATE_API_KEY_ON_LOGOUT: &str = "AUDIOBOOKSHELF_ROTATE_API_KEY_ON_LOGOUT";
pub const DEFAULT_AUDIOBOOKSHELF_DATA_DIR: &str = "audiobookshelf";
pub const DEFAULT_AUDIOBOOKSHELF_HLS_CACHE_MAX_MB: u64 = 2048;
pub const DEFAULT_AUDIOBOOKSHELF_TRANSCODER_MAX_CONCURRENT: u32 = 2;
pub const DATABASE_URL: &str = "DATABASE_URL";
pub const DATABASE_URL_DEFAULT_SQLITE: &str = "sqlite://./podcast.db";
pub const OIDC_JWKS: &str = "OIDC_JWKS";
pub const OIDC_AUTHORIZATION_ENDPOINT: &str = "OIDC_AUTHORIZATION_ENDPOINT";
pub const OIDC_TOKEN_ENDPOINT: &str = "OIDC_TOKEN_ENDPOINT";
pub const OIDC_REFRESH_INTERVAL: &str = "OIDC_REFRESH_INTERVAL";
pub const DEFAULT_OIDC_REFRESH_INTERVAL: u64 = 1000 * 60 * 2;
pub const REVERSE_PROXY: &str = "REVERSE_PROXY";
pub const REVERSE_PROXY_HEADER: &str = "REVERSE_PROXY_HEADER";
pub const REVERSE_PROXY_AUTO_SIGN_UP: &str = "REVERSE_PROXY_AUTO_SIGN_UP";
pub const PODFETCH_PROXY_FOR_REQUESTS: &str = "PODFETCH_PROXY";
#[cfg(feature = "postgresql")]
pub const CONNECTION_NUMBERS: &str = "DB_CONNECTIONS";
pub const S3_URL: &str = "S3_URL";
pub const S3_REGION: &str = "S3_REGION";
pub const S3_ACCESS_KEY: &str = "S3_ACCESS_KEY";
pub const S3_SECRET_KEY: &str = "S3_SECRET_KEY";
pub const S3_PROFILE: &str = "S3_PROFILE";
pub const S3_SECURITY_TOKEN: &str = "S3_SECURITY_TOKEN";
pub const S3_SESSION_TOKEN: &str = "S3_SESSION_TOKEN";
pub const POLLING_INTERVAL_DEFAULT: u32 = 300;
pub const USER_PODCAST_LIMIT: &str = "USER_PODCAST_LIMIT";
pub const DEFAULT_USER_PODCAST_LIMIT: u32 = 0;
pub const TRANSCRIPTION_API_BASE_URL: &str = "TRANSCRIPTION_API_BASE_URL";
pub const NTFY_URL: &str = "NTFY_URL";
pub const NTFY_TOKEN: &str = "NTFY_TOKEN";
pub const GOTIFY_URL: &str = "GOTIFY_URL";
pub const GOTIFY_TOKEN: &str = "GOTIFY_TOKEN";
pub const WEBHOOK_URL: &str = "WEBHOOK_URL";
pub const PUBLIC_URL: &str = "PUBLIC_URL";
pub const TRANSCRIPTION_API_KEY: &str = "TRANSCRIPTION_API_KEY";
pub const TRANSCRIPTION_MODEL: &str = "TRANSCRIPTION_MODEL";
pub const DEFAULT_TRANSCRIPTION_MODEL: &str = "whisper-1";

pub fn is_env_var_present_and_true(env_var: &str) -> bool {
    match var(env_var) {
        Ok(val) => val == "true" || val == "1" || val == "yes",
        Err(_) => false,
    }
}

#[derive(PartialEq, Clone, Debug, Default, Serialize, Deserialize)]
pub enum FileHandlerType {
    #[default]
    Local,
    S3,
}

impl Display for FileHandlerType {
    fn fmt(&self, f: &mut Formatter<'_>) -> std::fmt::Result {
        match self {
            FileHandlerType::Local => write!(f, "Local"),
            FileHandlerType::S3 => write!(f, "S3"),
        }
    }
}

#[derive(Debug, thiserror::Error)]
#[error("unknown file handler type '{0}' (expected 'Local' or 'S3')")]
pub struct UnknownFileHandlerType(pub String);

impl std::str::FromStr for FileHandlerType {
    type Err = UnknownFileHandlerType;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "Local" => Ok(FileHandlerType::Local),
            "S3" => Ok(FileHandlerType::S3),
            other => Err(UnknownFileHandlerType(other.to_owned())),
        }
    }
}

impl FileHandlerType {
    /// Parses a `download_location` stored in the database.
    ///
    /// PodFetch only ever writes `Local` or `S3`; anything else is logged and
    /// treated as `Local` so a single corrupt row cannot take a request down.
    pub fn from_stored(value: &str) -> Self {
        value.parse().unwrap_or_else(|e| {
            tracing::error!("{e}; treating it as 'Local'");
            FileHandlerType::Local
        })
    }
}

#[derive(Serialize, Deserialize, Clone, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct OidcConfig {
    pub authority: String,
    pub client_id: String,
    pub redirect_uri: String,
    pub scope: String,
    pub jwks_uri: String,
    pub refresh_interval: u64,
    /// Where the browser is sent to log in. From `OIDC_AUTHORIZATION_ENDPOINT`,
    /// the provider's discovery document, or - for older setups that put the
    /// authorization endpoint into `OIDC_AUTHORITY` - the authority itself.
    pub authorization_endpoint: String,
    /// Where the code is exchanged for tokens. From `OIDC_TOKEN_ENDPOINT`,
    /// the discovery document, or `<authority>/../token` for older setups.
    pub token_endpoint: String,
}

/// Endpoints found in the provider's `/.well-known/openid-configuration`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OidcEndpoints {
    pub authorization_endpoint: String,
    pub token_endpoint: String,
}

static DISCOVERED_OIDC_ENDPOINTS: std::sync::OnceLock<OidcEndpoints> = std::sync::OnceLock::new();

/// Remember the endpoints discovered at startup (first call wins).
pub fn set_discovered_oidc_endpoints(endpoints: OidcEndpoints) {
    let _ = DISCOVERED_OIDC_ENDPOINTS.set(endpoints);
}

impl OidcConfig {
    /// The pre-discovery behaviour: `OIDC_AUTHORITY` is the authorization
    /// endpoint and the token endpoint is its sibling `token`
    /// (e.g. Keycloak's `.../openid-connect/auth` and `.../openid-connect/token`).
    pub fn legacy_endpoints(authority: &str) -> OidcEndpoints {
        let base = format!("{}/", authority.trim_end_matches('/'));
        let token_endpoint = url::Url::parse(&base)
            .and_then(|url| url.join("../token"))
            .map_or_else(|_| format!("{base}../token"), |url| url.to_string());
        OidcEndpoints {
            authorization_endpoint: authority.to_string(),
            token_endpoint,
        }
    }

    /// URL of the provider's discovery document for `OIDC_AUTHORITY` used as
    /// issuer (e.g. `https://id.example.com` or `<keycloak>/realms/<realm>`).
    pub fn discovery_url(&self) -> String {
        format!(
            "{}/.well-known/openid-configuration",
            self.authority.trim_end_matches('/')
        )
    }

    /// Whether both endpoints were configured explicitly, so discovery is
    /// not needed.
    pub fn endpoints_configured_explicitly() -> bool {
        var(OIDC_AUTHORIZATION_ENDPOINT).is_ok_and(|v| !v.trim().is_empty())
            && var(OIDC_TOKEN_ENDPOINT).is_ok_and(|v| !v.trim().is_empty())
    }

    /// Apply discovered endpoints, keeping explicitly configured ones.
    fn with_discovered_endpoints(mut self, discovered: Option<&OidcEndpoints>) -> Self {
        let Some(discovered) = discovered else {
            return self;
        };
        if non_empty_var(OIDC_AUTHORIZATION_ENDPOINT).is_none() {
            self.authorization_endpoint = discovered.authorization_endpoint.clone();
        }
        if non_empty_var(OIDC_TOKEN_ENDPOINT).is_none() {
            self.token_endpoint = discovered.token_endpoint.clone();
        }
        self
    }
}

fn non_empty_var(name: &str) -> Option<String> {
    var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

#[derive(Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConfigModel {
    pub podindex_configured: bool,
    pub rss_feed: String,
    pub server_url: String,
    pub ws_url: String,
    pub basic_auth: bool,
    pub oidc_configured: bool,
    pub oidc_config: Option<OidcConfig>,
    pub reverse_proxy: bool,
    pub mopidy_integration_enabled: bool,
    pub transcription_enabled: bool,
}

#[derive(Clone)]
pub struct EnvironmentService {
    pub port: u16,
    pub polling_interval: u32,
    pub podindex_api_key: String,
    pub podindex_api_secret: String,
    pub http_basic: bool,
    pub username: Option<String>,
    pub password: Option<String>,
    pub oidc_config: Option<OidcConfig>,
    pub oidc_configured: bool,
    pub reverse_proxy: bool,
    pub reverse_proxy_config: Option<ReverseProxyConfig>,
    pub gpodder_integration_enabled: bool,
    pub audiobookshelf_integration_enabled: bool,
    pub mopidy_integration_enabled: bool,
    pub audiobookshelf_data_dir: String,
    pub audiobookshelf_hls_cache_max_mb: u64,
    pub audiobookshelf_transcoder_max_concurrent: u32,
    pub audiobookshelf_rotate_api_key_on_logout: bool,
    pub database_url: String,
    pub telegram_api: Option<TelegramConfig>,
    pub push: PushConfig,
    pub any_auth_enabled: bool,
    pub sub_directory: Option<String>,
    pub proxy_url: Option<String>,
    #[cfg(feature = "postgresql")]
    pub conn_number: i16,
    pub api_key_admin: Option<String>,
    pub default_file_handler: FileHandlerType,
    pub default_podfetch_folder: String,
    pub s3_config: S3Config,
    pub user_podcast_limit: u32,
    pub transcription_config: Option<TranscriptionConfig>,
}

#[derive(Clone, Default)]
pub struct S3Config {
    pub access_key: String,
    pub secret_key: String,
    pub security_token: Option<String>,
    pub session_token: Option<String>,
    pub profile: Option<String>,
    pub region: String,
    pub endpoint: String,
    pub bucket: String,
}

impl From<&S3Config> for Region {
    fn from(val: &S3Config) -> Self {
        Region::Custom {
            region: val.region.clone(),
            endpoint: val.endpoint.clone(),
        }
    }
}

impl S3Config {
    pub fn convert_to_string(self, id: &str) -> String {
        format!("/{}/{}", self.bucket, id)
    }
}

impl From<&S3Config> for Result<Box<Bucket>, S3Error> {
    fn from(val: &S3Config) -> Self {
        Bucket::new(val.bucket.as_str(), val.into(), val.into())
    }
}

impl From<&S3Config> for Credentials {
    fn from(val: &S3Config) -> Self {
        Credentials::new(
            Some(&val.access_key),
            Some(&val.secret_key),
            val.security_token.as_deref(),
            val.session_token.as_deref(),
            val.profile.as_deref(),
        )
        .expect("Failed to create S3 credentials from environment variables")
    }
}

#[derive(Clone)]
pub struct ReverseProxyConfig {
    pub header_name: String,
    pub auto_sign_up: bool,
}

#[derive(Clone)]
pub struct TelegramConfig {
    pub telegram_bot_token: String,
    pub telegram_chat_id: String,
}

/// Where push notifications go. Every channel is optional; all configured
/// channels get every notification.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct PushConfig {
    pub ntfy: Option<NtfyConfig>,
    pub gotify: Option<GotifyConfig>,
    pub webhook_url: Option<String>,
    /// The address people open PodFetch at, e.g. `https://podcasts.example.com/`.
    /// Notifications link to the episode when it is set.
    pub public_url: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NtfyConfig {
    /// The full topic URL, e.g. `https://ntfy.sh/my-podcasts`.
    pub topic_url: String,
    /// An access token for protected topics.
    pub token: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GotifyConfig {
    /// The server address, e.g. `https://gotify.example.com`.
    pub url: String,
    /// The token of the Gotify application PodFetch sends as.
    pub token: String,
}

impl PushConfig {
    /// Reads the push settings with `lookup` (the environment in production).
    /// Empty values count as not set; Gotify needs both its address and token.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Self {
        let value = |name: &str| {
            lookup(name)
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        let ntfy = value(NTFY_URL).map(|topic_url| NtfyConfig {
            topic_url,
            token: value(NTFY_TOKEN),
        });
        let gotify = match (value(GOTIFY_URL), value(GOTIFY_TOKEN)) {
            (Some(url), Some(token)) => Some(GotifyConfig {
                url: url.trim_end_matches('/').to_string(),
                token,
            }),
            _ => None,
        };
        let public_url = value(PUBLIC_URL).map(|url| format!("{}/", url.trim_end_matches('/')));
        PushConfig {
            ntfy,
            gotify,
            webhook_url: value(WEBHOOK_URL),
            public_url,
        }
    }

    pub fn any_channel(&self) -> bool {
        self.ntfy.is_some() || self.gotify.is_some() || self.webhook_url.is_some()
    }
}

#[derive(Clone)]
pub struct TranscriptionConfig {
    pub base_url: String,
    pub api_key: Option<String>,
    pub model: String,
}

impl Default for EnvironmentService {
    fn default() -> Self {
        Self::new()
    }
}

impl EnvironmentService {
    pub fn for_tests() -> Self {
        let mut environment = Self::new();
        #[cfg(feature = "sqlite")]
        {
            environment.database_url = "sqlite://./podcast.db".to_string();
        }
        #[cfg(feature = "postgresql")]
        {
            environment.database_url =
                "postgres://postgres:postgres@127.0.0.1:55002/postgres".to_string();
        }
        environment.http_basic = true;
        environment.username = Some("postgres".to_string());
        environment.password =
            Some("a942b37ccfaf5a813b1432caa209a43b9d144e47ad0de1549c289c253e556cd5".to_string());
        environment.gpodder_integration_enabled = true;
        environment.audiobookshelf_integration_enabled = true;
        environment.mopidy_integration_enabled = true;
        environment
    }

    pub fn max_database_connections(&self) -> u32 {
        #[cfg(feature = "postgresql")]
        {
            self.conn_number as u32
        }
        #[cfg(not(feature = "postgresql"))]
        {
            16
        }
    }

    fn handle_oidc() -> Option<OidcConfig> {
        let oidc_configured = is_env_var_present_and_true(OIDC_AUTH);
        if oidc_configured {
            let authority = var(OIDC_AUTHORITY).expect("OIDC authority not configured");
            let legacy = OidcConfig::legacy_endpoints(&authority);
            Some(OidcConfig {
                redirect_uri: var(OIDC_REDIRECT_URI).expect("OIDC redirect uri not configured"),
                authorization_endpoint: non_empty_var(OIDC_AUTHORIZATION_ENDPOINT)
                    .unwrap_or(legacy.authorization_endpoint),
                token_endpoint: non_empty_var(OIDC_TOKEN_ENDPOINT).unwrap_or(legacy.token_endpoint),
                authority,
                client_id: var(OIDC_CLIENT_ID).expect("OIDC client id not configured"),
                scope: var(OIDC_SCOPE).unwrap_or("openid profile email".to_string()),
                jwks_uri: var(OIDC_JWKS).unwrap(),
                refresh_interval: var(OIDC_REFRESH_INTERVAL)
                    .unwrap_or(DEFAULT_OIDC_REFRESH_INTERVAL.to_string())
                    .parse::<u64>()
                    .unwrap_or(DEFAULT_OIDC_REFRESH_INTERVAL),
            })
        } else {
            None
        }
    }

    pub fn new() -> EnvironmentService {
        let oidc_configured = Self::handle_oidc();

        let port = var(PORT)
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(DEFAULT_PORT);

        let opt_sub_dir = Some(var(SUB_DIRECTORY).unwrap_or_default());

        let password = var(PASSWORD).ok().map(sha256::digest);
        let telegram_api = Self::handle_telegram_config();
        let reverse_proxy_config = if is_env_var_present_and_true(REVERSE_PROXY) {
            Some(ReverseProxyConfig {
                header_name: var(REVERSE_PROXY_HEADER).unwrap_or("X-Forwarded-User".to_string()),
                auto_sign_up: is_env_var_present_and_true(REVERSE_PROXY_AUTO_SIGN_UP),
            })
        } else {
            None
        };
        let handler = Self::handle_default_file_handler();

        EnvironmentService {
            port,
            polling_interval: var(POLLING_INTERVAL)
                .ok()
                .and_then(|v| v.parse::<u32>().ok())
                .unwrap_or(POLLING_INTERVAL_DEFAULT),
            podindex_api_key: var(PODINDEX_API_KEY).unwrap_or_default(),
            podindex_api_secret: var(PODINDEX_API_SECRET).unwrap_or_default(),
            http_basic: is_env_var_present_and_true(BASIC_AUTH),
            username: var(USERNAME).ok(),
            password,
            oidc_configured: oidc_configured.is_some(),
            oidc_config: oidc_configured,
            reverse_proxy_config,
            gpodder_integration_enabled: is_env_var_present_and_true(GPODDER_INTEGRATION_ENABLED),
            audiobookshelf_integration_enabled: is_env_var_present_and_true(
                AUDIOBOOKSHELF_INTEGRATION_ENABLED,
            ),
            mopidy_integration_enabled: is_env_var_present_and_true(MOPIDY_INTEGRATION_ENABLED),
            audiobookshelf_data_dir: var(AUDIOBOOKSHELF_DATA_DIR)
                .unwrap_or(DEFAULT_AUDIOBOOKSHELF_DATA_DIR.to_string()),
            audiobookshelf_hls_cache_max_mb: var(AUDIOBOOKSHELF_HLS_CACHE_MAX_MB)
                .ok()
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(DEFAULT_AUDIOBOOKSHELF_HLS_CACHE_MAX_MB),
            audiobookshelf_transcoder_max_concurrent: var(AUDIOBOOKSHELF_TRANSCODER_MAX_CONCURRENT)
                .ok()
                .and_then(|v| v.parse::<u32>().ok())
                .unwrap_or(DEFAULT_AUDIOBOOKSHELF_TRANSCODER_MAX_CONCURRENT),
            audiobookshelf_rotate_api_key_on_logout: is_env_var_present_and_true(
                AUDIOBOOKSHELF_ROTATE_API_KEY_ON_LOGOUT,
            ),
            database_url: var(DATABASE_URL).unwrap_or(DATABASE_URL_DEFAULT_SQLITE.to_string()),
            telegram_api,
            push: PushConfig::from_lookup(|name| var(name).ok()),
            sub_directory: opt_sub_dir,
            proxy_url: var(PODFETCH_PROXY_FOR_REQUESTS).ok(),
            reverse_proxy: is_env_var_present_and_true(REVERSE_PROXY),
            any_auth_enabled: is_env_var_present_and_true(BASIC_AUTH)
                || is_env_var_present_and_true(OIDC_AUTH)
                || is_env_var_present_and_true(REVERSE_PROXY),
            #[cfg(feature = "postgresql")]
            conn_number: var(CONNECTION_NUMBERS)
                .unwrap_or("10".to_string())
                .parse::<i16>()
                .unwrap_or(10),
            api_key_admin: var(API_KEY).ok(),
            default_file_handler: handler.0,
            s3_config: handler.1,
            default_podfetch_folder: var(PODFETCH_FOLDER)
                .unwrap_or(DEFAULT_PODFETCH_FOLDER.to_string()),
            user_podcast_limit: var(USER_PODCAST_LIMIT)
                .ok()
                .and_then(|v| v.parse::<u32>().ok())
                .unwrap_or(DEFAULT_USER_PODCAST_LIMIT),
            transcription_config: Self::handle_transcription_config(),
        }
    }

    fn handle_default_file_handler() -> (FileHandlerType, S3Config) {
        match var(FILE_HANDLER) {
            Ok(handler) if handler == "s3" => (FileHandlerType::S3, Self::capture_s3_config()),
            _ => (FileHandlerType::Local, Self::capture_s3_config()),
        }
    }

    fn capture_s3_config() -> S3Config {
        let mut endpoint = Self::variable_or_default(S3_URL, "http://localhost:9000");
        if endpoint.ends_with('/') {
            endpoint = endpoint[0..endpoint.len() - 1].to_string();
        }

        S3Config {
            region: Self::variable_or_default(S3_REGION, "eu-central-1"),
            access_key: Self::variable_or_default(S3_ACCESS_KEY, ""),
            secret_key: Self::variable_or_default(S3_SECRET_KEY, ""),
            endpoint,
            profile: Self::variable_or_option(S3_PROFILE),
            bucket: Self::variable_or_default(PODFETCH_FOLDER, "podcasts"),
            security_token: Self::variable_or_option(S3_SECURITY_TOKEN),
            session_token: Self::variable_or_option(S3_SESSION_TOKEN),
        }
    }

    fn variable_or_default(var_name: &str, default: &str) -> String {
        var(var_name).unwrap_or(default.to_string())
    }

    fn variable_or_option(var_name: &str) -> Option<String> {
        var(var_name).ok()
    }

    fn handle_telegram_config() -> Option<TelegramConfig> {
        if is_env_var_present_and_true(TELEGRAM_API_ENABLED) {
            Some(TelegramConfig {
                telegram_bot_token: var(TELEGRAM_BOT_TOKEN)
                    .unwrap_or_else(|_| panic!("Telegram bot token not configured")),
                telegram_chat_id: var(TELEGRAM_BOT_CHAT_ID)
                    .unwrap_or_else(|_| panic!("Telegram chat id not configured")),
            })
        } else {
            None
        }
    }

    fn handle_transcription_config() -> Option<TranscriptionConfig> {
        let base_url = var(TRANSCRIPTION_API_BASE_URL)
            .ok()
            .filter(|value| !value.is_empty())?;

        Some(TranscriptionConfig {
            base_url: base_url.trim_end_matches('/').to_string(),
            api_key: var(TRANSCRIPTION_API_KEY).ok(),
            model: var(TRANSCRIPTION_MODEL).unwrap_or(DEFAULT_TRANSCRIPTION_MODEL.to_string()),
        })
    }

    pub fn get_polling_interval(&self) -> u32 {
        self.polling_interval
    }

    pub fn get_environment(&self) {
        println!("\n");
        tracing::info!("Starting with the following environment variables:");
        for (key, value) in env::vars() {
            tracing::debug!("{key}: {value}");
        }
        tracing::info!("Listening on port: {}", self.port);
        tracing::info!(
            "Polling interval for new episodes: {} minutes",
            self.polling_interval
        );
        tracing::info!(
            "Developer specifications available at http://localhost:{}/swagger-ui/index.html#/",
            self.port
        );
        tracing::info!(
            "GPodder integration enabled: {}",
            self.gpodder_integration_enabled
        );
        tracing::info!(
            "Audiobookshelf integration enabled: {}",
            self.audiobookshelf_integration_enabled
        );
        tracing::info!(
            "Mopidy integration enabled: {}",
            self.mopidy_integration_enabled
        );
        tracing::debug!("Database url is set to: {}", &self.database_url);
        tracing::info!(
            "Podindex API key&secret configured: {}",
            !self.podindex_api_key.is_empty() && !self.podindex_api_secret.is_empty()
        );
        println!("\n");
    }

    pub fn get_config(&self, server_url: &str) -> ConfigModel {
        ConfigModel {
            podindex_configured: !self.podindex_api_key.is_empty()
                && !self.podindex_api_secret.is_empty(),
            rss_feed: format!("{server_url}rss"),
            server_url: server_url.to_string(),
            reverse_proxy: self.reverse_proxy,
            basic_auth: self.http_basic,
            oidc_configured: self.oidc_configured,
            oidc_config: self
                .oidc_config
                .clone()
                .map(|config| config.with_discovered_endpoints(DISCOVERED_OIDC_ENDPOINTS.get())),
            ws_url: String::new(),
            mopidy_integration_enabled: self.mopidy_integration_enabled,
            transcription_enabled: self.transcription_config.is_some(),
        }
    }

    pub fn print_banner() {
        println!(
            r"
  ____           _ _____    _       _
 |  _ \ ___   __| |  ___|__| |_ ___| |__
 | |_) / _ \ / _` | |_ / _ \ __/ __| '_ \
 |  __/ (_) | (_| |  _|  __/ || (__| | | |
 |_|   \___/ \__,_|_|  \___|\__\___|_| |_|

        "
        );
    }
}

#[cfg(test)]
mod mopidy_config_tests {
    use super::*;

    #[test]
    fn config_model_exposes_mopidy_flag() {
        let mut env = EnvironmentService::new();
        env.mopidy_integration_enabled = true;
        let model = env.get_config("http://localhost:8000/");
        assert!(model.mopidy_integration_enabled);
    }
}

#[cfg(test)]
mod transcription_config_tests {
    use super::*;
    use serial_test::serial;
    use std::env;

    fn clear_transcription_env() {
        unsafe {
            env::remove_var(TRANSCRIPTION_API_BASE_URL);
            env::remove_var(TRANSCRIPTION_API_KEY);
            env::remove_var(TRANSCRIPTION_MODEL);
        }
    }

    #[test]
    #[serial]
    fn transcription_config_is_none_when_base_url_not_set() {
        clear_transcription_env();

        let config = EnvironmentService::handle_transcription_config();

        assert!(config.is_none());
    }

    #[test]
    #[serial]
    fn transcription_config_is_some_with_fields_and_default_model_when_base_url_set() {
        clear_transcription_env();
        unsafe {
            env::set_var(TRANSCRIPTION_API_BASE_URL, "http://localhost:9500");
            env::set_var(TRANSCRIPTION_API_KEY, "secret-key");
        }

        let config = EnvironmentService::handle_transcription_config()
            .expect("expected transcription config to be present");

        assert_eq!(config.base_url, "http://localhost:9500");
        assert_eq!(config.api_key, Some("secret-key".to_string()));
        assert_eq!(config.model, "whisper-1");

        clear_transcription_env();
    }

    #[test]
    #[serial]
    fn transcription_config_strips_trailing_slash_from_base_url() {
        clear_transcription_env();
        unsafe {
            env::set_var(TRANSCRIPTION_API_BASE_URL, "http://localhost:9500/");
        }

        let config = EnvironmentService::handle_transcription_config()
            .expect("expected transcription config to be present");

        assert_eq!(config.base_url, "http://localhost:9500");

        clear_transcription_env();
    }

    #[test]
    #[serial]
    fn transcription_config_uses_custom_model_and_no_api_key_when_unset() {
        clear_transcription_env();
        unsafe {
            env::set_var(TRANSCRIPTION_API_BASE_URL, "http://localhost:9500");
            env::set_var(TRANSCRIPTION_MODEL, "custom-model");
        }

        let config = EnvironmentService::handle_transcription_config()
            .expect("expected transcription config to be present");

        assert_eq!(config.model, "custom-model");
        assert_eq!(config.api_key, None);

        clear_transcription_env();
    }

    #[test]
    #[serial]
    fn environment_service_new_populates_transcription_config_from_env() {
        clear_transcription_env();
        unsafe {
            env::set_var(TRANSCRIPTION_API_BASE_URL, "http://localhost:9500");
        }

        let env_service = EnvironmentService::new();

        assert!(env_service.transcription_config.is_some());

        clear_transcription_env();
    }
}

#[cfg(test)]
mod push_config_tests {
    use super::*;
    use std::collections::HashMap;

    fn read(values: &[(&str, &str)]) -> PushConfig {
        let values: HashMap<String, String> = values
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        PushConfig::from_lookup(|name| values.get(name).cloned())
    }

    #[test]
    fn nothing_configured_means_no_channel() {
        let config = read(&[]);
        assert_eq!(config, PushConfig::default());
        assert!(!config.any_channel());
    }

    #[test]
    fn reads_every_channel() {
        let config = read(&[
            (NTFY_URL, "https://ntfy.sh/my-podcasts"),
            (NTFY_TOKEN, "tk_secret"),
            (GOTIFY_URL, "https://gotify.example.com/"),
            (GOTIFY_TOKEN, "app-token"),
            (WEBHOOK_URL, "https://hooks.example.com/podfetch"),
            (PUBLIC_URL, "https://podcasts.example.com"),
        ]);
        assert_eq!(
            config.ntfy,
            Some(NtfyConfig {
                topic_url: "https://ntfy.sh/my-podcasts".into(),
                token: Some("tk_secret".into()),
            })
        );
        assert_eq!(
            config.gotify,
            Some(GotifyConfig {
                url: "https://gotify.example.com".into(),
                token: "app-token".into(),
            })
        );
        assert_eq!(
            config.webhook_url.as_deref(),
            Some("https://hooks.example.com/podfetch")
        );
        assert_eq!(
            config.public_url.as_deref(),
            Some("https://podcasts.example.com/")
        );
        assert!(config.any_channel());
    }

    #[test]
    fn gotify_needs_address_and_token_and_empty_values_do_not_count() {
        let config = read(&[
            (GOTIFY_URL, "https://gotify.example.com"),
            (NTFY_URL, "  "),
            (NTFY_TOKEN, "x"),
        ]);
        assert_eq!(config.gotify, None);
        assert_eq!(config.ntfy, None);
        assert!(!config.any_channel());
    }
}
