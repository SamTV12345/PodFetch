//! Finding the PodFetch server the desktop app shows.

use std::time::Duration;
use url::Url;

/// What the user typed as a server address, as the server's base URL: a
/// missing scheme becomes `http://`, trailing slashes go, and a pasted
/// `/ui/...` link to the web UI points to the server it belongs to.
pub fn normalize_server_url(input: &str) -> Result<Url, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Enter the address of your PodFetch server.".into());
    }
    let with_scheme = if trimmed.contains("://") {
        trimmed.to_owned()
    } else {
        format!("http://{trimmed}")
    };
    let mut url =
        Url::parse(&with_scheme).map_err(|_| format!("\"{trimmed}\" is not a valid address."))?;
    if !matches!(url.scheme(), "http" | "https") || url.host().is_none() {
        return Err(format!("\"{trimmed}\" is not a valid address."));
    }

    let path = url.path().trim_end_matches('/');
    // PodFetch may run under a sub directory: keep everything before /ui.
    let base = format!("{path}/")
        .find("/ui/")
        .map_or(path, |index| &path[..index])
        .to_owned();
    url.set_path(&base);
    url.set_query(None);
    url.set_fragment(None);
    Ok(url)
}

/// The web UI of a server: `<server>/ui/`.
pub fn ui_url(server: &Url) -> Url {
    let mut ui = server.clone();
    ui.set_path(&format!("{}/ui/", server.path().trim_end_matches('/')));
    ui
}

fn api_url(server: &Url, path: &str) -> String {
    format!("{}{path}", server.as_str().trim_end_matches('/'))
}

/// Checks that a PodFetch server answers at the address: its public
/// `/api/v1/sys/config` endpoint returns its configuration.
pub async fn check_server(server: &Url) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(api_url(server, "/api/v1/sys/config"))
        .send()
        .await
        .map_err(|_| format!("Could not reach {server}."))?;
    if !response.status().is_success() {
        return Err(format!("No PodFetch server found at {server}."));
    }
    let config: serde_json::Value = response
        .json()
        .await
        .map_err(|_| format!("No PodFetch server found at {server}."))?;
    if config.get("basicAuth").is_some() {
        Ok(())
    } else {
        Err(format!("No PodFetch server found at {server}."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn adds_http_and_drops_trailing_slashes() {
        assert_eq!(
            normalize_server_url("  192.168.1.10:8000/ ")
                .unwrap()
                .as_str(),
            "http://192.168.1.10:8000/"
        );
        assert_eq!(
            normalize_server_url("https://pod.example")
                .unwrap()
                .as_str(),
            "https://pod.example/"
        );
    }

    #[test]
    fn keeps_a_sub_directory_but_not_the_ui_path() {
        assert_eq!(
            normalize_server_url("https://example.com/podfetch/")
                .unwrap()
                .as_str(),
            "https://example.com/podfetch"
        );
        assert_eq!(
            normalize_server_url("https://example.com/podfetch/ui/podcasts/1?x=1#top")
                .unwrap()
                .as_str(),
            "https://example.com/podfetch"
        );
        assert_eq!(
            normalize_server_url("https://pod.example/ui")
                .unwrap()
                .as_str(),
            "https://pod.example/"
        );
        // A directory that only starts with "ui" is not the web UI.
        assert_eq!(
            normalize_server_url("https://pod.example/uia")
                .unwrap()
                .as_str(),
            "https://pod.example/uia"
        );
    }

    #[test]
    fn rejects_what_is_not_a_web_address() {
        assert!(normalize_server_url("").is_err());
        assert!(normalize_server_url("   ").is_err());
        assert!(normalize_server_url("ftp://pod.example").is_err());
        assert!(normalize_server_url("http://").is_err());
    }

    #[test]
    fn the_ui_lives_under_ui() {
        let root = normalize_server_url("pod.example").unwrap();
        assert_eq!(ui_url(&root).as_str(), "http://pod.example/ui/");
        let sub = normalize_server_url("https://example.com/podfetch").unwrap();
        assert_eq!(ui_url(&sub).as_str(), "https://example.com/podfetch/ui/");
    }

    /// Answers one request with `status` and `body`; returns the server's URL.
    async fn serve_once(status: &'static str, body: &'static str) -> Url {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut request = [0u8; 1024];
            let _ = stream.read(&mut request).await;
            let response = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = stream.write_all(response.as_bytes()).await;
        });
        Url::parse(&format!("http://{address}")).unwrap()
    }

    #[tokio::test]
    async fn accepts_a_podfetch_server() {
        let server = serve_once("200 OK", r#"{"basicAuth":true,"oidcConfigured":false}"#).await;
        assert_eq!(check_server(&server).await, Ok(()));
    }

    #[tokio::test]
    async fn rejects_other_web_servers() {
        let server = serve_once("200 OK", r#"{"hello":"world"}"#).await;
        assert!(check_server(&server).await.is_err());
        let server = serve_once("404 Not Found", "{}").await;
        assert!(check_server(&server).await.is_err());
    }

    #[tokio::test]
    async fn reports_an_unreachable_server() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        drop(listener);
        let error = check_server(&Url::parse(&format!("http://{address}")).unwrap())
            .await
            .unwrap_err();
        assert!(error.starts_with("Could not reach"), "{error}");
    }
}
