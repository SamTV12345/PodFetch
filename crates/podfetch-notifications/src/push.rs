//! Sending notifications to ntfy, Gotify, Telegram and webhooks.

use crate::channel::ChannelConfig;
use reqwest::{StatusCode, Url};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(15);
const TELEGRAM_API: &str = "https://api.telegram.org";

/// Something worth telling the channels about, independent of the channel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Notice {
    NewEpisode {
        podcast_id: Option<String>,
        podcast_name: String,
        /// The episode's id in the catalog (the one the UI links to).
        episode_id: Option<String>,
        episode_name: String,
    },
    DownloadFailed {
        podcast_id: Option<String>,
        episode_name: String,
        reason: String,
    },
    /// Sent from the settings to check a channel.
    Test,
}

/// What a notification says, ready for any channel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PushMessage {
    pub title: String,
    pub body: String,
    /// Opens PodFetch at the episode, when the channel knows PodFetch's address.
    pub link: Option<String>,
    pub urgent: bool,
    /// The JSON a webhook receives.
    pub payload: Value,
}

impl PushMessage {
    /// The message for `notice`; links start at `link_base` (ending in `/`).
    pub fn for_notice(notice: &Notice, link_base: Option<&str>) -> Self {
        match notice {
            Notice::NewEpisode {
                podcast_id,
                podcast_name,
                episode_id,
                episode_name,
            } => {
                let link =
                    link_base
                        .zip(podcast_id.as_deref())
                        .map(|(base, podcast)| match episode_id {
                            Some(episode) => {
                                format!("{base}ui/podcasts/{podcast}/episodes/{episode}")
                            }
                            None => format!("{base}ui/podcasts/{podcast}/episodes"),
                        });
                Self {
                    title: format!("New episode of {podcast_name}"),
                    body: episode_name.clone(),
                    link: link.clone(),
                    urgent: false,
                    payload: json!({
                        "event": "episode_downloaded",
                        "podcast": { "id": podcast_id, "name": podcast_name },
                        "episode": { "id": episode_id, "name": episode_name },
                        "url": link,
                    }),
                }
            }
            Notice::DownloadFailed {
                podcast_id,
                episode_name,
                reason,
            } => {
                let link = link_base
                    .zip(podcast_id.as_deref())
                    .map(|(base, podcast)| format!("{base}ui/podcasts/{podcast}/episodes"));
                Self {
                    title: "Download failed".to_string(),
                    body: format!("{episode_name}: {reason}"),
                    link: link.clone(),
                    urgent: true,
                    payload: json!({
                        "event": "episode_download_failed",
                        "podcast": { "id": podcast_id },
                        "episode": { "name": episode_name },
                        "reason": reason,
                        "url": link,
                    }),
                }
            }
            Notice::Test => {
                let link = link_base.map(|base| format!("{base}ui/"));
                Self {
                    title: "PodFetch".to_string(),
                    body: "This channel works. New episodes will show up here.".to_string(),
                    link: link.clone(),
                    urgent: false,
                    payload: json!({ "event": "test", "url": link }),
                }
            }
        }
    }
}

/// Why sending failed: worth another try later, or not (e.g. a wrong token).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PushError {
    Retry(String),
    Permanent(String),
}

impl PushError {
    pub fn message(&self) -> &str {
        match self {
            Self::Retry(message) | Self::Permanent(message) => message,
        }
    }
}

impl std::fmt::Display for PushError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.message())
    }
}

/// Sends messages to channels over HTTP.
#[derive(Clone)]
pub struct Sender {
    client: reqwest::Client,
    telegram_api: String,
}

impl Default for Sender {
    fn default() -> Self {
        Self::new()
    }
}

impl Sender {
    pub fn new() -> Self {
        Self::with_telegram_api(TELEGRAM_API)
    }

    /// For tests: talks to `telegram_api` instead of api.telegram.org.
    pub fn with_telegram_api(telegram_api: &str) -> Self {
        let client = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .user_agent(concat!("PodFetch/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("an HTTP client with a timeout and a user agent");
        Self {
            client,
            telegram_api: telegram_api.trim_end_matches('/').to_string(),
        }
    }

    pub async fn send(
        &self,
        config: &ChannelConfig,
        message: &PushMessage,
    ) -> Result<(), PushError> {
        match config {
            ChannelConfig::Ntfy { topic_url, token } => {
                self.ntfy(topic_url, token.as_deref(), message).await
            }
            ChannelConfig::Gotify { url, token } => self.gotify(url, token, message).await,
            ChannelConfig::Telegram { bot_token, chat_id } => {
                self.telegram(bot_token, chat_id, message).await
            }
            ChannelConfig::Webhook { url } => self.webhook(url, message).await,
        }
    }

    /// ntfy takes JSON at the server root with the topic in the body, which
    /// keeps titles with umlauts or emoji intact (HTTP headers would not).
    async fn ntfy(
        &self,
        topic_url: &str,
        token: Option<&str>,
        message: &PushMessage,
    ) -> Result<(), PushError> {
        let (server, topic) = split_topic_url(topic_url)?;
        let mut body = json!({
            "topic": topic,
            "title": message.title,
            "message": message.body,
            "tags": [if message.urgent { "warning" } else { "headphones" }],
            "priority": if message.urgent { 4 } else { 3 },
        });
        if let Some(link) = &message.link {
            body["click"] = json!(link);
        }
        let mut request = self.client.post(server).json(&body);
        if let Some(token) = token {
            request = request.bearer_auth(token);
        }
        check("ntfy", request.send().await).await
    }

    async fn gotify(&self, url: &str, token: &str, message: &PushMessage) -> Result<(), PushError> {
        let mut body = json!({
            "title": message.title,
            "message": message.body,
            "priority": if message.urgent { 8 } else { 5 },
        });
        if let Some(link) = &message.link {
            body["extras"] = json!({ "client::notification": { "click": { "url": link } } });
        }
        let request = self
            .client
            .post(format!("{}/message", url.trim_end_matches('/')))
            .header("X-Gotify-Key", token)
            .json(&body);
        check("Gotify", request.send().await).await
    }

    async fn telegram(
        &self,
        bot_token: &str,
        chat_id: &str,
        message: &PushMessage,
    ) -> Result<(), PushError> {
        let mut text = format!(
            "<strong>{}</strong>\n{}",
            escape_html(&message.title),
            escape_html(&message.body)
        );
        if let Some(link) = &message.link {
            text.push_str(&format!(
                "\n<a href=\"{}\">Open in PodFetch</a>",
                escape_html(link)
            ));
        }
        let request = self
            .client
            .post(format!("{}/bot{bot_token}/sendMessage", self.telegram_api))
            .json(&json!({ "chat_id": chat_id, "text": text, "parse_mode": "HTML" }));
        // The URL contains the bot token: keep it out of error messages.
        let response = request.send().await.map_err(reqwest::Error::without_url);
        check("Telegram", response).await
    }

    async fn webhook(&self, url: &str, message: &PushMessage) -> Result<(), PushError> {
        let mut payload = message.payload.clone();
        payload["title"] = json!(message.title);
        payload["message"] = json!(message.body);
        check(
            "The webhook",
            self.client.post(url).json(&payload).send().await,
        )
        .await
    }
}

/// Telegram rejects HTML messages with unescaped `<`, `>` or `&`, which
/// episode titles regularly contain.
fn escape_html(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn split_topic_url(topic_url: &str) -> Result<(Url, String), PushError> {
    let invalid = || PushError::Permanent(format!("{topic_url} is not an ntfy topic URL"));
    let mut url = Url::parse(topic_url).map_err(|_| invalid())?;
    let topic = url
        .path_segments()
        .and_then(|mut segments| segments.rfind(|segment| !segment.is_empty()))
        .map(str::to_string)
        .ok_or_else(invalid)?;
    let path = url.path().trim_end_matches('/').to_string();
    url.set_path(&path[..path.len() - topic.len()]);
    url.set_query(None);
    Ok((url, topic))
}

async fn check(
    channel: &str,
    response: Result<reqwest::Response, reqwest::Error>,
) -> Result<(), PushError> {
    let response =
        response.map_err(|e| PushError::Retry(format!("{channel} is not reachable: {e}")))?;
    let status = response.status();
    if status.is_success() {
        return Ok(());
    }
    let text = response.text().await.unwrap_or_default();
    let message = format!(
        "{channel} answered {status}: {}",
        text.chars().take(200).collect::<String>()
    );
    if status.is_client_error()
        && status != StatusCode::TOO_MANY_REQUESTS
        && status != StatusCode::REQUEST_TIMEOUT
    {
        Err(PushError::Permanent(message))
    } else {
        Err(PushError::Retry(message))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::Router;
    use axum::extract::{Request, State};
    use axum::http::StatusCode as AxumStatus;
    use axum::routing::post;
    use std::sync::{Arc, Mutex};

    #[derive(Debug, Clone)]
    struct Received {
        path: String,
        headers: Vec<(String, String)>,
        body: Value,
    }

    impl Received {
        fn header(&self, name: &str) -> Option<&str> {
            self.headers
                .iter()
                .find(|(n, _)| n == name)
                .map(|(_, v)| v.as_str())
        }
    }

    type Log = Arc<Mutex<Vec<Received>>>;

    /// A server that records every POST and answers with `status`.
    async fn server(status: AxumStatus) -> (String, Log) {
        let log: Log = Arc::default();
        async fn record(
            State((log, status)): State<(Log, AxumStatus)>,
            request: Request,
        ) -> AxumStatus {
            let path = request.uri().to_string();
            let headers = request
                .headers()
                .iter()
                .map(|(n, v)| (n.to_string(), v.to_str().unwrap_or_default().to_string()))
                .collect();
            let bytes = axum::body::to_bytes(request.into_body(), usize::MAX)
                .await
                .unwrap();
            let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
            log.lock().unwrap().push(Received {
                path,
                headers,
                body,
            });
            status
        }
        let app = Router::new()
            .fallback(post(record))
            .with_state((log.clone(), status));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        (format!("http://{address}"), log)
    }

    fn new_episode() -> Notice {
        Notice::NewEpisode {
            podcast_id: Some("p-1".into()),
            podcast_name: "Darknet Diaries".into(),
            episode_id: Some("e-1".into()),
            episode_name: "180: Conti <ransomware> & more".into(),
        }
    }

    fn message() -> PushMessage {
        PushMessage::for_notice(&new_episode(), Some("https://podcasts.example.com/"))
    }

    const LINK: &str = "https://podcasts.example.com/ui/podcasts/p-1/episodes/e-1";

    #[test]
    fn messages_link_to_the_episode_when_the_address_is_known() {
        let m = message();
        assert_eq!(m.title, "New episode of Darknet Diaries");
        assert_eq!(m.link.as_deref(), Some(LINK));
        assert_eq!(m.payload["event"], "episode_downloaded");
        assert_eq!(m.payload["episode"]["id"], "e-1");
        assert!(!m.urgent);

        assert_eq!(PushMessage::for_notice(&new_episode(), None).link, None);

        let failed = PushMessage::for_notice(
            &Notice::DownloadFailed {
                podcast_id: Some("p-1".into()),
                episode_name: "Ep".into(),
                reason: "404".into(),
            },
            Some("https://podcasts.example.com/"),
        );
        assert_eq!(failed.body, "Ep: 404");
        assert!(failed.urgent);
        assert_eq!(
            failed.link.as_deref(),
            Some("https://podcasts.example.com/ui/podcasts/p-1/episodes")
        );
        assert_eq!(failed.payload["reason"], "404");

        let test = PushMessage::for_notice(&Notice::Test, Some("https://podcasts.example.com/"));
        assert_eq!(test.payload["event"], "test");
        assert_eq!(
            test.link.as_deref(),
            Some("https://podcasts.example.com/ui/")
        );
    }

    #[test]
    fn notices_are_stored_as_tagged_json() {
        let json = serde_json::to_value(new_episode()).unwrap();
        assert_eq!(json["type"], "new_episode");
        assert_eq!(
            serde_json::from_value::<Notice>(json).unwrap(),
            new_episode()
        );
    }

    #[test]
    fn splits_ntfy_topic_urls() {
        let split =
            |url: &str| split_topic_url(url).map(|(server, topic)| (server.to_string(), topic));
        assert_eq!(
            split("https://ntfy.sh/podcasts"),
            Ok(("https://ntfy.sh/".into(), "podcasts".into()))
        );
        assert_eq!(
            split("https://example.com/ntfy/podcasts/"),
            Ok(("https://example.com/ntfy/".into(), "podcasts".into()))
        );
        assert!(matches!(
            split("https://ntfy.sh/"),
            Err(PushError::Permanent(_))
        ));
        assert!(matches!(split("not a url"), Err(PushError::Permanent(_))));
    }

    #[tokio::test]
    async fn ntfy_gets_json_with_topic_title_link_and_token() {
        let (base, log) = server(AxumStatus::OK).await;
        let config = ChannelConfig::Ntfy {
            topic_url: format!("{base}/my-podcasts"),
            token: Some("tk_1".into()),
        };

        Sender::new().send(&config, &message()).await.unwrap();

        let received = log.lock().unwrap()[0].clone();
        assert_eq!(received.path, "/");
        assert_eq!(received.header("authorization"), Some("Bearer tk_1"));
        assert_eq!(received.body["topic"], "my-podcasts");
        assert_eq!(received.body["title"], "New episode of Darknet Diaries");
        assert_eq!(received.body["message"], "180: Conti <ransomware> & more");
        assert_eq!(received.body["click"], LINK);
        assert_eq!(received.body["priority"], 3);
        assert_eq!(received.body["tags"], json!(["headphones"]));
    }

    #[tokio::test]
    async fn gotify_gets_the_message_with_its_app_token() {
        let (base, log) = server(AxumStatus::OK).await;
        let config = ChannelConfig::Gotify {
            url: format!("{base}/"),
            token: "app-token".into(),
        };

        Sender::new().send(&config, &message()).await.unwrap();

        let received = log.lock().unwrap()[0].clone();
        assert_eq!(received.path, "/message");
        assert_eq!(received.header("x-gotify-key"), Some("app-token"));
        assert_eq!(received.body["priority"], 5);
        assert_eq!(
            received.body["extras"]["client::notification"]["click"]["url"],
            LINK
        );
    }

    #[tokio::test]
    async fn telegram_gets_escaped_html_for_the_chat() {
        let (base, log) = server(AxumStatus::OK).await;
        let config = ChannelConfig::Telegram {
            bot_token: "123:abc".into(),
            chat_id: "-1001".into(),
        };

        Sender::with_telegram_api(&base)
            .send(&config, &message())
            .await
            .unwrap();

        let received = log.lock().unwrap()[0].clone();
        assert_eq!(received.path, "/bot123:abc/sendMessage");
        assert_eq!(received.body["chat_id"], "-1001");
        assert_eq!(received.body["parse_mode"], "HTML");
        assert_eq!(
            received.body["text"],
            format!(
                "<strong>New episode of Darknet Diaries</strong>\n180: Conti &lt;ransomware&gt; &amp; more\n<a href=\"{LINK}\">Open in PodFetch</a>"
            )
        );
    }

    #[tokio::test]
    async fn telegram_errors_do_not_reveal_the_bot_token() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        drop(listener);
        let config = ChannelConfig::Telegram {
            bot_token: "123:secret".into(),
            chat_id: "1".into(),
        };

        let error = Sender::with_telegram_api(&format!("http://{address}"))
            .send(&config, &message())
            .await
            .unwrap_err();

        assert!(matches!(error, PushError::Retry(_)));
        assert!(!error.message().contains("secret"), "{error}");
    }

    #[tokio::test]
    async fn the_webhook_gets_the_event_as_json() {
        let (base, log) = server(AxumStatus::NO_CONTENT).await;
        let config = ChannelConfig::Webhook {
            url: format!("{base}/hook"),
        };

        Sender::new().send(&config, &message()).await.unwrap();

        let received = log.lock().unwrap()[0].clone();
        assert_eq!(received.path, "/hook");
        assert_eq!(received.body["event"], "episode_downloaded");
        assert_eq!(received.body["podcast"]["name"], "Darknet Diaries");
        assert_eq!(received.body["title"], "New episode of Darknet Diaries");
    }

    #[tokio::test]
    async fn server_errors_are_retried_and_wrong_settings_are_not() {
        let (base, _) = server(AxumStatus::SERVICE_UNAVAILABLE).await;
        let result = Sender::new()
            .send(&ChannelConfig::Webhook { url: base }, &message())
            .await;
        assert!(matches!(result, Err(PushError::Retry(_))));

        let (base, _) = server(AxumStatus::UNAUTHORIZED).await;
        let config = ChannelConfig::Gotify {
            url: base,
            token: "wrong".into(),
        };
        assert!(matches!(
            Sender::new().send(&config, &message()).await,
            Err(PushError::Permanent(_))
        ));

        let (base, _) = server(AxumStatus::TOO_MANY_REQUESTS).await;
        let config = ChannelConfig::Ntfy {
            topic_url: format!("{base}/t"),
            token: None,
        };
        assert!(matches!(
            Sender::new().send(&config, &message()).await,
            Err(PushError::Retry(_))
        ));
    }
}
