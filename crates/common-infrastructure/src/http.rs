use crate::config::EnvironmentService;
use chrono::NaiveDate;
use reqwest::blocking::ClientBuilder as BlockingClientBuilder;
use reqwest::header::HeaderValue;
use reqwest::{ClientBuilder, Proxy};

/// A Chrome version and the day it was current. Chrome counts up every two
/// weeks, less over the holidays; 15 days stay close to that without naming a
/// version that doesn't exist yet. Bringing this up to date now and then keeps
/// it exact, but nothing breaks without.
const KNOWN_CHROME: (i64, NaiveDate) = (
    160,
    NaiveDate::from_ymd_opt(2026, 12, 30).expect("a valid date"),
);
const DAYS_PER_CHROME_VERSION: i64 = 15;

/// The `User-Agent` of a current Chrome. Some podcast hosts refuse or cut off
/// downloads for anything that isn't a browser (#324, #708).
pub fn browser_user_agent() -> String {
    chrome_user_agent(chrono::Utc::now().date_naive())
}

fn chrome_user_agent(today: NaiveDate) -> String {
    let (known, since) = KNOWN_CHROME;
    // A clock that is behind must not name an older version.
    let newer = (today - since).num_days().max(0) / DAYS_PER_CHROME_VERSION;
    format!(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
         (KHTML, like Gecko) Chrome/{}.0.0.0 Safari/537.36",
        known + newer
    )
}

/// The `User-Agent` for podcast hosts: the one from the settings, else a
/// browser's.
pub fn user_agent_or_browser(custom: Option<&str>) -> String {
    match custom.map(str::trim) {
        Some(custom) if is_valid_user_agent(custom) => custom.to_string(),
        _ => browser_user_agent(),
    }
}

/// Port to the settings: the `User-Agent` podcast hosts get to see.
pub trait UserAgentSource: Send + Sync {
    fn user_agent(&self) -> String;
}

/// A fixed name.
impl UserAgentSource for String {
    fn user_agent(&self) -> String {
        self.clone()
    }
}

/// Whether `value` can be sent as a `User-Agent`: printable ASCII only.
pub fn is_valid_user_agent(value: &str) -> bool {
    !value.is_empty() && value.is_ascii() && HeaderValue::from_str(value).is_ok()
}

pub fn get_async_sync_client(environment: &EnvironmentService) -> ClientBuilder {
    let mut builder = ClientBuilder::new();

    if let Some(unwrapped_proxy) = environment.proxy_url.clone() {
        match Proxy::all(unwrapped_proxy) {
            Ok(proxy) => {
                builder = builder.proxy(proxy);
            }
            Err(error) => {
                tracing::error!("Proxy is invalid {error}");
            }
        }
    }

    builder.user_agent(browser_user_agent())
}

pub fn get_sync_client(environment: &EnvironmentService) -> BlockingClientBuilder {
    let mut builder = BlockingClientBuilder::new();

    if let Some(unwrapped_proxy) = environment.proxy_url.clone() {
        match Proxy::all(unwrapped_proxy) {
            Ok(proxy) => {
                builder = builder.proxy(proxy);
            }
            Err(error) => {
                tracing::error!("Proxy is invalid {error}");
            }
        }
    }

    builder.user_agent(browser_user_agent())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn on(year: i32, month: u32, day: u32) -> String {
        chrome_user_agent(NaiveDate::from_ymd_opt(year, month, day).unwrap())
    }

    #[test]
    fn the_chrome_version_grows_with_the_date() {
        assert!(on(2026, 12, 30).contains(" Chrome/160.0.0.0 "));
        assert!(on(2027, 1, 13).contains(" Chrome/160.0.0.0 "));
        assert!(on(2027, 1, 14).contains(" Chrome/161.0.0.0 "));
        assert!(on(2027, 12, 30).contains(" Chrome/184.0.0.0 "));
        // A device without a clock starts in 1970.
        assert!(on(1970, 1, 1).contains(" Chrome/160.0.0.0 "));
    }

    #[test]
    fn a_name_from_the_settings_replaces_the_browser() {
        assert_eq!(user_agent_or_browser(Some(" PodFetch/6 ")), "PodFetch/6");
        for unusable in [None, Some(""), Some("  "), Some("a\r\nX: b"), Some("ü")] {
            assert_eq!(user_agent_or_browser(unusable), browser_user_agent());
        }
    }
}
