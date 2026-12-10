//! Notification channels: where notifications go besides the in-app list.
//!
//! An admin adds any number of them in the settings; each has a kind with
//! its own settings, a switch and the events it wants.

use chrono::NaiveDateTime;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

/// What a secret looks like when it leaves the server. Sending it back
/// unchanged keeps the stored secret.
pub const MASKED_SECRET: &str = "••••••••";

/// A channel's kind and settings. Stored as JSON, so field names are a
/// contract: add fields with defaults, never rename.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ChannelConfig {
    /// <https://ntfy.sh>: `topic_url` is the full topic URL.
    #[serde(rename_all = "camelCase")]
    Ntfy {
        topic_url: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        token: Option<String>,
    },
    /// <https://gotify.net>: the server address and an application token.
    #[serde(rename_all = "camelCase")]
    Gotify { url: String, token: String },
    /// A Telegram bot writing to one chat.
    #[serde(rename_all = "camelCase")]
    Telegram { bot_token: String, chat_id: String },
    /// Any URL that accepts a JSON `POST`.
    #[serde(rename_all = "camelCase")]
    Webhook { url: String },
}

impl ChannelConfig {
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Ntfy { .. } => "ntfy",
            Self::Gotify { .. } => "gotify",
            Self::Telegram { .. } => "telegram",
            Self::Webhook { .. } => "webhook",
        }
    }

    /// Checks what can be checked without sending anything.
    pub fn validate(&self) -> Result<(), String> {
        match self {
            Self::Ntfy { topic_url, .. } => {
                let url = web_url(topic_url, "topic URL")?;
                if url
                    .path_segments()
                    .and_then(|mut s| s.rfind(|s| !s.is_empty()))
                    .is_none()
                {
                    return Err(
                        "The ntfy topic URL needs a topic, e.g. https://ntfy.sh/my-podcasts".into(),
                    );
                }
                Ok(())
            }
            Self::Gotify { url, token } => {
                web_url(url, "Gotify address")?;
                required(token, "Gotify application token")
            }
            Self::Telegram { bot_token, chat_id } => {
                required(bot_token, "bot token")?;
                required(chat_id, "chat id")
            }
            Self::Webhook { url } => web_url(url, "webhook URL").map(|_| ()),
        }
    }

    /// The same settings with secrets replaced by [`MASKED_SECRET`].
    pub fn masked(&self) -> Self {
        let mask = |secret: &str| {
            if secret.is_empty() {
                String::new()
            } else {
                MASKED_SECRET.to_string()
            }
        };
        match self {
            Self::Ntfy { topic_url, token } => Self::Ntfy {
                topic_url: topic_url.clone(),
                token: token.as_deref().map(mask),
            },
            Self::Gotify { url, token } => Self::Gotify {
                url: url.clone(),
                token: mask(token),
            },
            Self::Telegram { bot_token, chat_id } => Self::Telegram {
                bot_token: mask(bot_token),
                chat_id: chat_id.clone(),
            },
            Self::Webhook { url } => Self::Webhook { url: url.clone() },
        }
    }

    /// Takes the stored secrets for fields that came back masked, so the UI
    /// never has to know them. Trims all values.
    pub fn keeping_secrets_of(self, stored: Option<&Self>) -> Self {
        let keep = |incoming: String, previous: Option<&String>| {
            if incoming == MASKED_SECRET {
                previous.cloned().unwrap_or_default()
            } else {
                incoming.trim().to_string()
            }
        };
        match (self, stored) {
            (Self::Ntfy { topic_url, token }, previous) => {
                let previous = match previous {
                    Some(Self::Ntfy { token, .. }) => token.as_ref(),
                    _ => None,
                };
                Self::Ntfy {
                    topic_url: topic_url.trim().to_string(),
                    token: token.map(|t| keep(t, previous)).filter(|t| !t.is_empty()),
                }
            }
            (Self::Gotify { url, token }, previous) => {
                let previous = match previous {
                    Some(Self::Gotify { token, .. }) => Some(token),
                    _ => None,
                };
                Self::Gotify {
                    url: url.trim().trim_end_matches('/').to_string(),
                    token: keep(token, previous),
                }
            }
            (Self::Telegram { bot_token, chat_id }, previous) => {
                let previous = match previous {
                    Some(Self::Telegram { bot_token, .. }) => Some(bot_token),
                    _ => None,
                };
                Self::Telegram {
                    bot_token: keep(bot_token, previous),
                    chat_id: chat_id.trim().to_string(),
                }
            }
            (Self::Webhook { url }, _) => Self::Webhook {
                url: url.trim().to_string(),
            },
        }
    }
}

fn web_url(value: &str, what: &str) -> Result<Url, String> {
    let url = Url::parse(value.trim()).map_err(|_| format!("The {what} is not a valid address"))?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err(format!("The {what} must start with http:// or https://"));
    }
    Ok(url)
}

fn required(value: &str, what: &str) -> Result<(), String> {
    if value.trim().is_empty() {
        Err(format!("The {what} is missing"))
    } else {
        Ok(())
    }
}

/// The events a channel can be told about.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChannelEvent {
    NewEpisode,
    DownloadFailed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotificationChannel {
    pub id: Uuid,
    pub name: String,
    pub config: ChannelConfig,
    /// The address PodFetch is opened at, e.g. `https://podcasts.example.com/`.
    /// Notifications link to the episode when it is set.
    pub link_base_url: Option<String>,
    pub enabled: bool,
    pub on_new_episode: bool,
    pub on_download_failed: bool,
    pub created_at: NaiveDateTime,
}

impl NotificationChannel {
    pub fn wants(&self, event: ChannelEvent) -> bool {
        self.enabled
            && match event {
                ChannelEvent::NewEpisode => self.on_new_episode,
                ChannelEvent::DownloadFailed => self.on_download_failed,
            }
    }
}

/// Normalises a link base URL to end with exactly one `/`; empty means none.
pub fn normalize_link_base(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(|v| format!("{}/", v.trim_end_matches('/')))
}

pub trait NotificationChannelRepository: Send + Sync {
    type Error;

    fn all(&self) -> Result<Vec<NotificationChannel>, Self::Error>;
    fn get(&self, id: Uuid) -> Result<Option<NotificationChannel>, Self::Error>;
    fn insert(&self, channel: &NotificationChannel) -> Result<(), Self::Error>;
    fn update(&self, channel: &NotificationChannel) -> Result<(), Self::Error>;
    /// Returns whether a channel was deleted.
    fn delete(&self, id: Uuid) -> Result<bool, Self::Error>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_is_stored_as_tagged_camel_case_json() {
        let config = ChannelConfig::Telegram {
            bot_token: "123:abc".into(),
            chat_id: "42".into(),
        };
        let json = serde_json::to_value(&config).unwrap();
        assert_eq!(
            json,
            serde_json::json!({"kind": "telegram", "botToken": "123:abc", "chatId": "42"})
        );
        assert_eq!(
            serde_json::from_value::<ChannelConfig>(json).unwrap(),
            config
        );

        let ntfy: ChannelConfig =
            serde_json::from_str(r#"{"kind":"ntfy","topicUrl":"https://ntfy.sh/t"}"#).unwrap();
        assert_eq!(
            ntfy,
            ChannelConfig::Ntfy {
                topic_url: "https://ntfy.sh/t".into(),
                token: None
            }
        );
    }

    #[test]
    fn validation_explains_what_is_wrong() {
        let ok = [
            ChannelConfig::Ntfy {
                topic_url: "https://ntfy.sh/podcasts".into(),
                token: None,
            },
            ChannelConfig::Gotify {
                url: "http://gotify.lan".into(),
                token: "t".into(),
            },
            ChannelConfig::Telegram {
                bot_token: "1:a".into(),
                chat_id: "-100".into(),
            },
            ChannelConfig::Webhook {
                url: "https://hooks.example.com/x".into(),
            },
        ];
        for config in ok {
            assert_eq!(config.validate(), Ok(()), "{config:?}");
        }
        let errors = [
            (
                ChannelConfig::Ntfy {
                    topic_url: "https://ntfy.sh/".into(),
                    token: None,
                },
                "needs a topic",
            ),
            (
                ChannelConfig::Ntfy {
                    topic_url: "ntfy.sh/x".into(),
                    token: None,
                },
                "not a valid address",
            ),
            (
                ChannelConfig::Gotify {
                    url: "ftp://gotify".into(),
                    token: "t".into(),
                },
                "http://",
            ),
            (
                ChannelConfig::Gotify {
                    url: "https://gotify".into(),
                    token: " ".into(),
                },
                "token is missing",
            ),
            (
                ChannelConfig::Telegram {
                    bot_token: "1:a".into(),
                    chat_id: String::new(),
                },
                "chat id is missing",
            ),
            (
                ChannelConfig::Webhook { url: String::new() },
                "not a valid address",
            ),
        ];
        for (config, expected) in errors {
            let error = config.validate().unwrap_err();
            assert!(
                error.contains(expected),
                "{error} should contain {expected}"
            );
        }
    }

    #[test]
    fn secrets_leave_masked_and_masked_secrets_are_kept() {
        let stored = ChannelConfig::Gotify {
            url: "https://g.example".into(),
            token: "secret".into(),
        };
        let masked = stored.masked();
        assert_eq!(
            masked,
            ChannelConfig::Gotify {
                url: "https://g.example".into(),
                token: MASKED_SECRET.into()
            }
        );

        let edited = ChannelConfig::Gotify {
            url: " https://g2.example/ ".into(),
            token: MASKED_SECRET.into(),
        };
        assert_eq!(
            edited.keeping_secrets_of(Some(&stored)),
            ChannelConfig::Gotify {
                url: "https://g2.example".into(),
                token: "secret".into()
            }
        );

        let replaced = ChannelConfig::Gotify {
            url: "https://g.example".into(),
            token: " new ".into(),
        };
        assert_eq!(
            replaced.keeping_secrets_of(Some(&stored)),
            ChannelConfig::Gotify {
                url: "https://g.example".into(),
                token: "new".into()
            }
        );

        // A mask without a stored secret (e.g. another kind before) stays empty.
        let telegram = ChannelConfig::Telegram {
            bot_token: MASKED_SECRET.into(),
            chat_id: "1".into(),
        };
        assert_eq!(
            telegram.keeping_secrets_of(Some(&stored)),
            ChannelConfig::Telegram {
                bot_token: String::new(),
                chat_id: "1".into()
            }
        );

        let ntfy = ChannelConfig::Ntfy {
            topic_url: "https://ntfy.sh/t".into(),
            token: None,
        };
        assert_eq!(ntfy.masked(), ntfy);
        let ntfy_with_token = ChannelConfig::Ntfy {
            topic_url: "https://ntfy.sh/t".into(),
            token: Some(String::new()),
        };
        assert_eq!(
            ntfy_with_token.keeping_secrets_of(None),
            ChannelConfig::Ntfy {
                topic_url: "https://ntfy.sh/t".into(),
                token: None
            }
        );
    }

    #[test]
    fn channels_want_only_their_events_when_enabled() {
        let mut channel = NotificationChannel {
            id: Uuid::nil(),
            name: "Phone".into(),
            config: ChannelConfig::Webhook {
                url: "https://x.example".into(),
            },
            link_base_url: None,
            enabled: true,
            on_new_episode: true,
            on_download_failed: false,
            created_at: NaiveDateTime::default(),
        };
        assert!(channel.wants(ChannelEvent::NewEpisode));
        assert!(!channel.wants(ChannelEvent::DownloadFailed));
        channel.enabled = false;
        assert!(!channel.wants(ChannelEvent::NewEpisode));
    }

    #[test]
    fn link_bases_end_with_one_slash() {
        assert_eq!(
            normalize_link_base(Some("https://p.example")),
            Some("https://p.example/".into())
        );
        assert_eq!(
            normalize_link_base(Some("https://p.example/sub//")),
            Some("https://p.example/sub/".into())
        );
        assert_eq!(normalize_link_base(Some("  ")), None);
        assert_eq!(normalize_link_base(None), None);
    }
}
