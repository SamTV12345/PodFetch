//! Push notifications to ntfy, Gotify and any webhook.
//!
//! Each channel is sent to by its own event handler (see [`crate::handlers`]),
//! so an outage of one is retried without sending the others twice.

use common_infrastructure::config::{GotifyConfig, NtfyConfig, PushConfig};
use reqwest::{StatusCode, Url};
use serde::Serialize;
use serde_json::{Value, json};
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(15);

/// What a push notification says, independent of the channel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PushMessage {
    pub title: String,
    pub body: String,
    /// Opens the episode in PodFetch, when the public address is known.
    pub link: Option<String>,
    pub kind: PushKind,
    /// The JSON a webhook receives.
    pub payload: Value,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PushKind {
    NewEpisode,
    DownloadFailed,
}

impl PushKind {
    fn ntfy_priority(self) -> u8 {
        match self {
            Self::NewEpisode => 3,
            Self::DownloadFailed => 4,
        }
    }

    fn gotify_priority(self) -> u8 {
        match self {
            Self::NewEpisode => 5,
            Self::DownloadFailed => 8,
        }
    }

    fn ntfy_tags(self) -> &'static [&'static str] {
        match self {
            Self::NewEpisode => &["headphones"],
            Self::DownloadFailed => &["warning"],
        }
    }
}

/// Why sending failed: worth another try later, or not (e.g. a wrong token).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PushError {
    Retry(String),
    Permanent(String),
}

impl std::fmt::Display for PushError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Retry(message) | Self::Permanent(message) => f.write_str(message),
        }
    }
}

/// The message for a downloaded episode.
pub fn new_episode(
    public_url: Option<&str>,
    podcast_id: Option<&str>,
    podcast_name: &str,
    episode_id: Option<&str>,
    episode_name: &str,
) -> PushMessage {
    let link = episode_link(public_url, podcast_id, episode_id);
    PushMessage {
        title: format!("New episode of {podcast_name}"),
        body: episode_name.to_string(),
        link: link.clone(),
        kind: PushKind::NewEpisode,
        payload: json!({
            "event": "episode_downloaded",
            "podcast": { "id": podcast_id, "name": podcast_name },
            "episode": { "id": episode_id, "name": episode_name },
            "url": link,
        }),
    }
}

/// The message for an episode that could not be downloaded.
pub fn download_failed(
    public_url: Option<&str>,
    podcast_id: Option<&str>,
    episode_name: &str,
    reason: &str,
) -> PushMessage {
    let link = podcast_id
        .zip(public_url)
        .map(|(podcast, base)| format!("{base}ui/podcasts/{podcast}/episodes"));
    PushMessage {
        title: "Download failed".to_string(),
        body: format!("{episode_name}: {reason}"),
        link: link.clone(),
        kind: PushKind::DownloadFailed,
        payload: json!({
            "event": "episode_download_failed",
            "podcast": { "id": podcast_id },
            "episode": { "name": episode_name },
            "reason": reason,
            "url": link,
        }),
    }
}

fn episode_link(
    public_url: Option<&str>,
    podcast_id: Option<&str>,
    episode_id: Option<&str>,
) -> Option<String> {
    let base = public_url?;
    let podcast = podcast_id?;
    Some(match episode_id {
        Some(episode) => format!("{base}ui/podcasts/{podcast}/episodes/{episode}"),
        None => format!("{base}ui/podcasts/{podcast}/episodes"),
    })
}

/// Sends push notifications to the configured channels.
#[derive(Clone)]
pub struct PushNotifier {
    client: reqwest::Client,
    config: PushConfig,
}

impl PushNotifier {
    /// `None` when no channel is configured.
    pub fn new(config: PushConfig) -> Option<Self> {
        if !config.any_channel() {
            return None;
        }
        let client = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .user_agent(concat!("PodFetch/", env!("CARGO_PKG_VERSION")))
            .build()
            .ok()?;
        Some(Self { client, config })
    }

    pub fn config(&self) -> &PushConfig {
        &self.config
    }

    pub async fn send_ntfy(&self, message: &PushMessage) -> Result<(), PushError> {
        let Some(ntfy) = &self.config.ntfy else {
            return Ok(());
        };
        let (server, topic) = split_topic_url(ntfy)?;
        let body = NtfyMessage {
            topic,
            title: &message.title,
            message: &message.body,
            tags: message.kind.ntfy_tags(),
            priority: message.kind.ntfy_priority(),
            click: message.link.as_deref(),
        };
        let mut request = self.client.post(server).json(&body);
        if let Some(token) = &ntfy.token {
            request = request.bearer_auth(token);
        }
        check("ntfy", request.send().await).await
    }

    pub async fn send_gotify(&self, message: &PushMessage) -> Result<(), PushError> {
        let Some(GotifyConfig { url, token }) = &self.config.gotify else {
            return Ok(());
        };
        let mut body = json!({
            "title": message.title,
            "message": message.body,
            "priority": message.kind.gotify_priority(),
        });
        if let Some(link) = &message.link {
            body["extras"] = json!({ "client::notification": { "click": { "url": link } } });
        }
        let request = self
            .client
            .post(format!("{url}/message"))
            .header("X-Gotify-Key", token)
            .json(&body);
        check("Gotify", request.send().await).await
    }

    pub async fn send_webhook(&self, message: &PushMessage) -> Result<(), PushError> {
        let Some(url) = &self.config.webhook_url else {
            return Ok(());
        };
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

#[derive(Serialize)]
struct NtfyMessage<'a> {
    topic: String,
    title: &'a str,
    message: &'a str,
    tags: &'a [&'a str],
    priority: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    click: Option<&'a str>,
}

/// ntfy takes JSON at the server root with the topic in the body, which keeps
/// titles with umlauts or emoji intact (HTTP headers would not).
fn split_topic_url(ntfy: &NtfyConfig) -> Result<(Url, String), PushError> {
    let invalid =
        || PushError::Permanent(format!("NTFY_URL is not a topic URL: {}", ntfy.topic_url));
    let mut url = Url::parse(&ntfy.topic_url).map_err(|_| invalid())?;
    let topic = url
        .path_segments()
        .and_then(|mut segments| segments.rfind(|segment| !segment.is_empty()))
        .map(str::to_string)
        .ok_or_else(invalid)?;
    let path = url.path().trim_end_matches('/');
    let server_path = &path[..path.len() - topic.len()];
    let server_path = server_path.to_string();
    url.set_path(&server_path);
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

    fn message() -> PushMessage {
        new_episode(
            Some("https://podcasts.example.com/"),
            Some("p-1"),
            "Darknet Diaries",
            Some("e-1"),
            "180: Conti — the ransomware gang",
        )
    }

    fn notifier(config: PushConfig) -> PushNotifier {
        PushNotifier::new(config).expect("a channel is configured")
    }

    #[test]
    fn no_channel_no_notifier() {
        assert!(PushNotifier::new(PushConfig::default()).is_none());
    }

    #[test]
    fn messages_link_to_the_episode_when_the_public_address_is_known() {
        let m = message();
        assert_eq!(m.title, "New episode of Darknet Diaries");
        assert_eq!(
            m.link.as_deref(),
            Some("https://podcasts.example.com/ui/podcasts/p-1/episodes/e-1")
        );
        assert_eq!(m.payload["event"], "episode_downloaded");
        assert_eq!(m.payload["episode"]["id"], "e-1");

        let without = new_episode(None, Some("p-1"), "Darknet Diaries", Some("e-1"), "x");
        assert_eq!(without.link, None);

        let failed = download_failed(
            Some("https://podcasts.example.com/"),
            Some("p-1"),
            "Ep",
            "404",
        );
        assert_eq!(failed.body, "Ep: 404");
        assert_eq!(
            failed.link.as_deref(),
            Some("https://podcasts.example.com/ui/podcasts/p-1/episodes")
        );
        assert_eq!(failed.payload["reason"], "404");
    }

    #[test]
    fn splits_ntfy_topic_urls() {
        let split = |url: &str| {
            split_topic_url(&NtfyConfig {
                topic_url: url.into(),
                token: None,
            })
            .map(|(server, topic)| (server.to_string(), topic))
        };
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
        let push = notifier(PushConfig {
            ntfy: Some(NtfyConfig {
                topic_url: format!("{base}/my-podcasts"),
                token: Some("tk_1".into()),
            }),
            ..PushConfig::default()
        });

        push.send_ntfy(&message()).await.unwrap();

        let received = log.lock().unwrap()[0].clone();
        assert_eq!(received.path, "/");
        assert_eq!(received.header("authorization"), Some("Bearer tk_1"));
        assert_eq!(received.body["topic"], "my-podcasts");
        assert_eq!(received.body["title"], "New episode of Darknet Diaries");
        assert_eq!(received.body["message"], "180: Conti — the ransomware gang");
        assert_eq!(
            received.body["click"],
            "https://podcasts.example.com/ui/podcasts/p-1/episodes/e-1"
        );
        assert_eq!(received.body["priority"], 3);
        assert_eq!(received.body["tags"], json!(["headphones"]));
    }

    #[tokio::test]
    async fn gotify_gets_the_message_with_its_app_token() {
        let (base, log) = server(AxumStatus::OK).await;
        let push = notifier(PushConfig {
            gotify: Some(GotifyConfig {
                url: base,
                token: "app-token".into(),
            }),
            ..PushConfig::default()
        });

        push.send_gotify(&message()).await.unwrap();

        let received = log.lock().unwrap()[0].clone();
        assert_eq!(received.path, "/message");
        assert_eq!(received.header("x-gotify-key"), Some("app-token"));
        assert_eq!(received.body["title"], "New episode of Darknet Diaries");
        assert_eq!(received.body["priority"], 5);
        assert_eq!(
            received.body["extras"]["client::notification"]["click"]["url"],
            "https://podcasts.example.com/ui/podcasts/p-1/episodes/e-1"
        );
    }

    #[tokio::test]
    async fn the_webhook_gets_the_event_as_json() {
        let (base, log) = server(AxumStatus::NO_CONTENT).await;
        let push = notifier(PushConfig {
            webhook_url: Some(format!("{base}/hook")),
            ..PushConfig::default()
        });

        push.send_webhook(&message()).await.unwrap();

        let received = log.lock().unwrap()[0].clone();
        assert_eq!(received.path, "/hook");
        assert_eq!(received.body["event"], "episode_downloaded");
        assert_eq!(received.body["podcast"]["name"], "Darknet Diaries");
        assert_eq!(received.body["episode"]["id"], "e-1");
        assert_eq!(received.body["title"], "New episode of Darknet Diaries");
    }

    #[tokio::test]
    async fn server_errors_are_retried_and_wrong_settings_are_not() {
        let (base, _) = server(AxumStatus::SERVICE_UNAVAILABLE).await;
        let push = notifier(PushConfig {
            webhook_url: Some(base),
            ..PushConfig::default()
        });
        assert!(matches!(
            push.send_webhook(&message()).await,
            Err(PushError::Retry(_))
        ));

        let (base, _) = server(AxumStatus::UNAUTHORIZED).await;
        let push = notifier(PushConfig {
            gotify: Some(GotifyConfig {
                url: base,
                token: "wrong".into(),
            }),
            ..PushConfig::default()
        });
        assert!(matches!(
            push.send_gotify(&message()).await,
            Err(PushError::Permanent(_))
        ));

        let (base, _) = server(AxumStatus::TOO_MANY_REQUESTS).await;
        let push = notifier(PushConfig {
            ntfy: Some(NtfyConfig {
                topic_url: format!("{base}/t"),
                token: None,
            }),
            ..PushConfig::default()
        });
        assert!(matches!(
            push.send_ntfy(&message()).await,
            Err(PushError::Retry(_))
        ));
    }

    #[tokio::test]
    async fn an_unreachable_server_is_retried() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        drop(listener);
        let push = notifier(PushConfig {
            webhook_url: Some(format!("http://{address}")),
            ..PushConfig::default()
        });
        assert!(matches!(
            push.send_webhook(&message()).await,
            Err(PushError::Retry(_))
        ));
    }

    #[tokio::test]
    async fn unconfigured_channels_send_nothing() {
        let (base, log) = server(AxumStatus::OK).await;
        let push = notifier(PushConfig {
            webhook_url: Some(base),
            ..PushConfig::default()
        });
        push.send_ntfy(&message()).await.unwrap();
        push.send_gotify(&message()).await.unwrap();
        assert!(log.lock().unwrap().is_empty());
    }
}
