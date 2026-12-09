//! A hint when a newer release is out. The web UI comes from the server and
//! is always current; only this small shell needs an occasional download.

use semver::Version;
use std::time::Duration;

pub const RELEASES_PAGE: &str = "https://github.com/SamTV12345/PodFetch/releases/latest";
const LATEST_RELEASE_API: &str = "https://api.github.com/repos/SamTV12345/PodFetch/releases/latest";

/// The release tag (`v6.1.0`) when it is newer than the running version.
pub fn newer_release(current: &str, tag: &str) -> Option<Version> {
    let current = Version::parse(current).ok()?;
    let latest = Version::parse(tag.trim().trim_start_matches('v')).ok()?;
    (latest > current).then_some(latest)
}

/// Asks GitHub for the latest release; None when it is not newer or GitHub
/// can't be reached (no hint is better than an error at startup).
pub async fn check_for_update(current: &str) -> Option<Version> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        // GitHub's API refuses requests without a user agent.
        .user_agent(concat!("PodFetch-Desktop/", env!("CARGO_PKG_VERSION")))
        .build()
        .ok()?;
    let release: serde_json::Value = client
        .get(LATEST_RELEASE_API)
        .send()
        .await
        .ok()?
        .json()
        .await
        .ok()?;
    newer_release(current, release.get("tag_name")?.as_str()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_only_newer_releases() {
        assert_eq!(
            newer_release("6.0.1", "v6.1.0"),
            Some(Version::new(6, 1, 0))
        );
        assert_eq!(newer_release("6.0.1", "6.0.2"), Some(Version::new(6, 0, 2)));
        assert_eq!(newer_release("6.0.1", "v6.0.1"), None);
        assert_eq!(newer_release("6.1.0", "v6.0.9"), None);
    }

    #[test]
    fn a_full_release_is_newer_than_its_pre_release() {
        assert!(newer_release("7.0.0-beta.1", "v7.0.0").is_some());
        assert!(newer_release("7.0.0", "v7.0.0-beta.1").is_none());
    }

    #[test]
    fn ignores_tags_that_are_no_version() {
        assert_eq!(newer_release("6.0.1", "nightly"), None);
        assert_eq!(newer_release("not-a-version", "v7.0.0"), None);
    }
}
