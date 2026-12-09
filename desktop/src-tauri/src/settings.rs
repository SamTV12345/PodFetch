//! What the app remembers between starts.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Base URL of the PodFetch server, as normalized when connecting.
    pub server_url: Option<String>,
}

/// Settings stored as JSON in a file.
pub struct SettingsFile {
    path: PathBuf,
}

impl SettingsFile {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    /// The stored settings; defaults when the file is missing or unreadable,
    /// so a damaged file only means connecting again.
    pub fn load(&self) -> Settings {
        fs::read_to_string(&self.path)
            .ok()
            .and_then(|content| serde_json::from_str(&content).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, settings: &Settings) -> Result<(), String> {
        if let Some(dir) = self.path.parent() {
            fs::create_dir_all(dir).map_err(|error| error.to_string())?;
        }
        let json = serde_json::to_string_pretty(settings).map_err(|error| error.to_string())?;
        // Write next to the file and rename: a crash can't leave half a file.
        let temporary = self.path.with_extension("json.tmp");
        fs::write(&temporary, json).map_err(|error| error.to_string())?;
        fs::rename(&temporary, &self.path).map_err(|error| error.to_string())
    }

    #[cfg(test)]
    pub fn path(&self) -> &std::path::Path {
        &self.path
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temporary_file(name: &str) -> SettingsFile {
        let dir =
            std::env::temp_dir().join(format!("podfetch-desktop-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        SettingsFile::new(dir.join("settings.json"))
    }

    #[test]
    fn starts_without_a_server() {
        assert_eq!(temporary_file("empty").load(), Settings::default());
    }

    #[test]
    fn remembers_the_server() {
        let file = temporary_file("roundtrip");
        let settings = Settings {
            server_url: Some("https://pod.example/".into()),
        };

        file.save(&settings).unwrap();

        assert_eq!(file.load(), settings);
        assert!(
            fs::read_to_string(file.path())
                .unwrap()
                .contains("\"serverUrl\"")
        );
    }

    #[test]
    fn a_damaged_file_means_connecting_again() {
        let file = temporary_file("damaged");
        fs::create_dir_all(file.path().parent().unwrap()).unwrap();
        fs::write(file.path(), "{ not json").unwrap();

        assert_eq!(file.load(), Settings::default());
    }
}
