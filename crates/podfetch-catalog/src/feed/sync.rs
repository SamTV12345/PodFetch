//! Refreshing a podcast from its feed: new episodes are added, known ones
//! updated, the podcast's metadata and image taken over.
//!
//! The catalog doesn't call other contexts. What they need from the feed —
//! the transcript tags of the items, a cover the podcast didn't have — is
//! in the [`SyncReport`]; the caller hands it on.

use super::duration_filter::{Admission, Admitter, DurationFilter};
use super::read::{self, FeedTranscript};
use crate::domain::podcast::{Podcast, PodcastRepository};
use crate::domain::podcast_episode::{NewPodcastEpisode, PodcastEpisode, PodcastEpisodeRepository};
use crate::feed::youtube::{self, YoutubeLink};
use crate::persistence::podcast::DieselPodcastRepository;
use crate::persistence::podcast_episode::DieselPodcastEpisodeRepository;
use common_infrastructure::config::EnvironmentService;
use common_infrastructure::db::Database;
use common_infrastructure::error::{
    CustomError, CustomErrorInner, ErrorSeverity, map_reqwest_error,
};
use common_infrastructure::http::{UserAgentSource, get_sync_client};
use common_infrastructure::runtime::is_default_image_url;
use reqwest::header::{ACCEPT, HeaderMap, HeaderValue};
use rss::{Channel, Guid, Item};
use std::sync::Arc;
use uuid::Uuid;

/// A feed as fetched: its final URL (after redirects) and its content.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FetchedFeed {
    pub url: String,
    pub content: String,
    /// The feed moved for good: it was reached only through permanent
    /// redirects (301/308), so `url` is its new home. Temporary redirects
    /// (tracking or CDN hops) don't count.
    pub moved_permanently: bool,
}

/// A link someone wants to subscribe to, as the feed to subscribe.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedFeed {
    pub url: String,
    /// The cover, when the feed itself has none (a YouTube channel's avatar).
    pub image_url: Option<String>,
}

/// Port to the network: fetches a feed.
pub trait FeedFetcher: Send + Sync {
    fn fetch(&self, feed_url: &str) -> Result<FetchedFeed, CustomError>;

    /// The feed behind a link: for most links the link itself, for a
    /// YouTube channel or playlist its feed.
    fn resolve(&self, url: &str) -> Result<ResolvedFeed, CustomError> {
        Ok(ResolvedFeed {
            url: url.to_string(),
            image_url: None,
        })
    }
}

/// Fetches feeds over HTTP, following redirects.
pub struct HttpFeedFetcher {
    environment: Arc<EnvironmentService>,
    user_agent: Arc<dyn UserAgentSource>,
}

impl HttpFeedFetcher {
    pub fn new(environment: Arc<EnvironmentService>, user_agent: Arc<dyn UserAgentSource>) -> Self {
        Self {
            environment,
            user_agent,
        }
    }
}

impl FeedFetcher for HttpFeedFetcher {
    fn fetch(&self, feed_url: &str) -> Result<FetchedFeed, CustomError> {
        // Follows every redirect, as the feed refresh always did, and
        // remembers their status codes.
        let hops = Arc::new(std::sync::Mutex::new(Vec::new()));
        let seen = hops.clone();
        let client = get_sync_client(&self.environment)
            .user_agent(self.user_agent.user_agent())
            .redirect(reqwest::redirect::Policy::custom(move |attempt| {
                if let Ok(mut seen) = seen.lock() {
                    seen.push(attempt.status());
                }
                attempt.follow()
            }))
            .build()
            .map_err(map_reqwest_error)?;
        let mut headers = HeaderMap::new();
        headers.append(
            ACCEPT,
            HeaderValue::from_static("application/rss+xml,application/xml"),
        );
        let response = client
            .get(feed_url)
            .headers(headers)
            .send()
            .map_err(map_reqwest_error)?;
        let url = response.url().to_string();
        let mut content = response.text().map_err(map_reqwest_error)?;
        // YouTube's feeds are Atom: read on as RSS like any podcast.
        if youtube::is_youtube_feed(feed_url) {
            content = youtube::atom_to_rss(&content, youtube::is_playlist_feed(feed_url)).map_err(
                |error| {
                    CustomError::from(CustomErrorInner::BadRequest(
                        format!("Invalid YouTube feed: {error}"),
                        ErrorSeverity::Info,
                    ))
                },
            )?;
        }
        let hops = hops.lock().map_or_else(|_| Vec::new(), |h| h.clone());
        Ok(FetchedFeed {
            url,
            content,
            moved_permanently: moved_permanently(&hops),
        })
    }

    fn resolve(&self, url: &str) -> Result<ResolvedFeed, CustomError> {
        let feed = |url: String, image_url: Option<String>| ResolvedFeed { url, image_url };
        match youtube::classify(url) {
            None | Some(YoutubeLink::Feed(_)) => Ok(feed(url.to_string(), None)),
            Some(YoutubeLink::Playlist(id)) => Ok(feed(youtube::playlist_feed(&id), None)),
            Some(YoutubeLink::Channel(id)) => {
                let page = self
                    .youtube_page(&format!("https://www.youtube.com/channel/{id}"))
                    .ok();
                let image = page.as_deref().and_then(youtube::image_in_page);
                Ok(feed(youtube::channel_feed(&id), image))
            }
            Some(YoutubeLink::Page(page_url)) => {
                let page = self.youtube_page(&page_url).ok();
                let id = match page.as_deref().and_then(youtube::channel_id_in_page) {
                    Some(id) => id,
                    // The page may be a consent wall; yt-dlp knows its way.
                    None => common_infrastructure::ytdlp::YtDlp::from(self.environment.as_ref())
                        .channel_id(&page_url)?,
                };
                let image = page.as_deref().and_then(youtube::image_in_page);
                Ok(feed(youtube::channel_feed(&id), image))
            }
        }
    }
}

impl HttpFeedFetcher {
    /// A YouTube page's HTML, past the cookie consent wall EU visitors get.
    /// Always asked for as a browser: the page is read as a browser gets it.
    fn youtube_page(&self, url: &str) -> Result<String, CustomError> {
        let client = get_sync_client(&self.environment)
            .build()
            .map_err(map_reqwest_error)?;
        let mut headers = HeaderMap::new();
        headers.append(
            reqwest::header::COOKIE,
            HeaderValue::from_static("SOCS=CAI; CONSENT=YES+cb"),
        );
        headers.append(
            reqwest::header::ACCEPT_LANGUAGE,
            HeaderValue::from_static("en"),
        );
        client
            .get(url)
            .headers(headers)
            .send()
            .and_then(reqwest::blocking::Response::text)
            .map_err(map_reqwest_error)
    }
}

/// Whether a chain of redirects means the feed moved for good: there was
/// at least one, and every one was permanent.
pub(crate) fn moved_permanently(hops: &[reqwest::StatusCode]) -> bool {
    !hops.is_empty()
        && hops.iter().all(|status| {
            matches!(
                *status,
                reqwest::StatusCode::MOVED_PERMANENTLY | reqwest::StatusCode::PERMANENT_REDIRECT
            )
        })
}

/// What a refresh found that other contexts may need.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SyncReport {
    /// The episodes new in the catalog.
    pub inserted: Vec<PodcastEpisode>,
    /// The `<podcast:transcript>` tags of every item with tags, new or
    /// known, by catalog episode id, in feed order.
    pub transcripts: Vec<(Uuid, Vec<FeedTranscript>)>,
    /// The feed's image, when the podcast had only the default cover so far.
    pub new_cover: Option<String>,
    /// How many new episodes were hidden for their length. They are in the
    /// catalog, but not in `inserted`: nothing is announced or downloaded.
    pub hidden: usize,
}

pub struct FeedSync {
    podcasts: DieselPodcastRepository,
    episodes: DieselPodcastEpisodeRepository,
    fetcher: Arc<dyn FeedFetcher>,
    duration_filter: Option<DurationFilter>,
}

fn invalid_feed(name: &str, error: impl std::fmt::Debug) -> CustomError {
    CustomErrorInner::BadRequest(
        format!("Error parsing podcast {name} with cause {error:?}"),
        ErrorSeverity::Error,
    )
    .into()
}

impl FeedSync {
    pub fn new(database: Database, fetcher: Arc<dyn FeedFetcher>) -> Self {
        Self {
            podcasts: DieselPodcastRepository::new(database.clone()),
            episodes: DieselPodcastEpisodeRepository::new(database),
            fetcher,
            duration_filter: None,
        }
    }

    /// Lets a podcast's duration limits decide which new episodes are shown.
    /// Without it every new episode is.
    #[must_use]
    pub fn with_duration_filter(mut self, filter: DurationFilter) -> Self {
        self.duration_filter = Some(filter);
        self
    }

    /// Refreshes the podcast from its feed.
    #[tracing::instrument(skip_all, fields(podcast_id = %podcast.id, podcast_name = %podcast.name))]
    pub fn sync(&self, podcast: &Podcast) -> Result<SyncReport, CustomError> {
        let fetched = self.fetcher.fetch(&podcast.rssfeed)?;
        let channel = Channel::read_from(fetched.content.as_bytes()).map_err(|e| {
            tracing::info!(
                "Error parsing podcast {} {:?} with cause {:?}",
                podcast.name,
                fetched.content,
                e
            );
            invalid_feed(&podcast.name, e)
        })?;

        if fetched.moved_permanently && fetched.url != podcast.rssfeed {
            tracing::info!("The podcast {} has moved to {}", podcast.name, fetched.url);
            self.podcasts.move_feed(podcast.id, &fetched.url)?;
            // The enclosure URLs are taken over below, with every item.
        }
        self.follow_new_feed_url(podcast, &channel)?;
        if let Some(update) = read::metadata(&channel, podcast.id) {
            self.podcasts.update_metadata(update)?;
        }
        let mut report = SyncReport {
            new_cover: self.take_over_image(podcast, &channel)?,
            ..SyncReport::default()
        };

        let mut admitter = match &self.duration_filter {
            Some(filter) => Some(Admitter::new(filter, podcast.id)?),
            None => None,
        };

        for item in &channel.items {
            let Some(enclosure) = &item.enclosure else {
                tracing::info!(
                    "Skipping podcast episode {:?} as it has no enclosure",
                    item.title
                );
                continue;
            };
            let known = match &item.guid {
                Some(guid) => self.episodes.find_by_guid(&guid.value)?,
                None => self
                    .episodes
                    .find_by_url(&enclosure.url, Some(podcast.id))?,
            };
            let episode_id = match known {
                Some(episode) => {
                    self.update_known(podcast, item, &enclosure.url, &episode)?;
                    episode.id
                }
                None => {
                    let admission = match admitter.as_mut() {
                        Some(admitter) => {
                            admitter.admit(feed_seconds(item), youtube_video_id(item).as_deref())
                        }
                        None => Admission::Show(None),
                    };
                    if admission == Admission::Retry {
                        continue;
                    }
                    let inserted = self.insert(podcast, item, &enclosure.url, admission)?;
                    if inserted.hidden_reason.is_some() {
                        report.hidden += 1;
                        continue;
                    }
                    let id = inserted.id;
                    report.inserted.push(inserted);
                    id
                }
            };
            let transcripts = read::transcripts(item);
            if !transcripts.is_empty() {
                report.transcripts.push((episode_id, transcripts));
            }
        }
        Ok(report)
    }

    /// Takes over a changed title, enclosure, date, description or image.
    fn update_known(
        &self,
        podcast: &Podcast,
        item: &Item,
        enclosure_url: &str,
        episode: &PodcastEpisode,
    ) -> Result<(), CustomError> {
        let mut updated = episode.clone();
        if let Some(title) = &item.title {
            updated.name.clone_from(title);
        }
        updated.url = enclosure_url.to_owned();
        if let Some(media_type) = enclosure_type(item) {
            updated.media_type = Some(media_type);
        }
        // A date that can't be read doesn't replace a real one, but it does
        // replace the made-up one of older versions.
        let date = read::recording_date(item);
        if !date.is_empty() || episode.date_of_recording == read::OLD_FALLBACK_DATE {
            updated.date_of_recording = date;
        }
        if let Some(description) = &item.description {
            updated.description.clone_from(description);
        }
        // Backfill missing episode artwork with the parent podcast's image so
        // older rows that stored the default fallback get repaired on the next
        // feed refresh.
        let itunes_image = item.itunes_ext.as_ref().and_then(|ext| ext.image.clone());
        if let Some(itunes_image) = itunes_image {
            updated.image_url = itunes_image;
        } else if is_default_image_url(&updated.image_url)
            && !is_default_image_url(&podcast.original_image_url)
        {
            updated.image_url.clone_from(&podcast.original_image_url);
        }

        if updated.name != episode.name
            || updated.url != episode.url
            || updated.date_of_recording != episode.date_of_recording
            || updated.description != episode.description
            || updated.image_url != episode.image_url
            || updated.media_type != episode.media_type
        {
            self.episodes.update(&updated)?;
        }
        Ok(())
    }

    fn insert(
        &self,
        podcast: &Podcast,
        item: &Item,
        enclosure_url: &str,
        admission: Admission,
    ) -> Result<PodcastEpisode, CustomError> {
        let mut duration = 0;
        // Fall back to the parent podcast's image (the one that wraps all
        // episodes) when an episode carries no image of its own.
        let mut image_url = podcast.original_image_url.clone();
        if let Some(itunes_ext) = &item.itunes_ext {
            if let Some(itunes_duration) = &itunes_ext.duration {
                duration = read::duration(itunes_duration);
            }
            if let Some(itunes_image) = &itunes_ext.image {
                image_url.clone_from(itunes_image);
            }
        }
        let guid = item
            .guid
            .clone()
            .unwrap_or(Guid {
                value: Uuid::new_v4().to_string(),
                ..Default::default()
            })
            .value;
        let youtube_video_id = youtube_video_id(item);
        // The length the limits were decided on, which is more than the feed
        // knows for a YouTube video.
        let hidden_reason = match admission {
            Admission::Show(Some(seconds)) => {
                duration = seconds;
                None
            }
            Admission::Hide { reason, seconds } => {
                duration = seconds;
                Some(reason)
            }
            Admission::Show(None) | Admission::Retry => None,
        };
        Ok(self.episodes.create(NewPodcastEpisode {
            podcast_id: podcast.id,
            episode_id: Uuid::new_v4().to_string(),
            name: item
                .title
                .clone()
                .unwrap_or_else(|| "No title given".to_string()),
            url: enclosure_url.to_owned(),
            date_of_recording: read::recording_date(item),
            image_url,
            total_time: duration as i32,
            description: item.description.clone().unwrap_or_default(),
            guid,
            youtube_video_id,
            media_type: enclosure_type(item),
            hidden_reason,
        })?)
    }

    /// Stores the feed's image as the podcast's original image. Returns it
    /// when the podcast had only the default cover so far.
    fn take_over_image(
        &self,
        podcast: &Podcast,
        channel: &Channel,
    ) -> Result<Option<String>, CustomError> {
        let image_url = read::channel_image_url(channel);
        self.podcasts
            .update_original_image_url(podcast.id, image_url.as_deref().unwrap_or(""))?;
        // Podcasts that were added without a usable image (e.g. a feed that
        // only had <itunes:image>, which older versions ignored) got the
        // default cover; the real one can be fetched now.
        Ok(image_url.filter(|_| is_default_image_url(&podcast.original_image_url)))
    }

    /// Follows `<itunes:new-feed-url>`: stores the new feed URL and takes
    /// over the enclosure URLs of the episodes from the new feed.
    fn follow_new_feed_url(&self, podcast: &Podcast, channel: &Channel) -> Result<(), CustomError> {
        let Some(new_url) = channel
            .itunes_ext
            .as_ref()
            .and_then(|ext| ext.new_feed_url.as_ref())
        else {
            return Ok(());
        };
        self.podcasts.move_feed(podcast.id, new_url)?;

        // As before: the refetch goes to the feed URL the podcast was loaded
        // with, not to the new one.
        let fetched = self.fetcher.fetch(&podcast.rssfeed)?;
        let channel = Channel::read_from(fetched.content.as_bytes()).map_err(|e| {
            CustomError::from(CustomErrorInner::BadRequest(
                format!("Invalid podcast feed after redirect to {new_url}: {e}"),
                ErrorSeverity::Warning,
            ))
        })?;
        for item in channel.items() {
            let (Some(guid), Some(enclosure)) = (&item.guid, &item.enclosure) else {
                tracing::debug!(
                    "Skipping redirected item {:?} without guid/enclosure",
                    item.title
                );
                continue;
            };
            if let Some(mut episode) = self.episodes.find_by_guid(&guid.value)? {
                episode.url.clone_from(&enclosure.url);
                self.episodes.update(&episode)?;
            }
        }
        Ok(())
    }
}

/// The enclosure's type as the feed states it (`video/mp4`), if it does.
/// The length the feed states for an item, in seconds; 0 when it states none.
fn feed_seconds(item: &Item) -> u32 {
    item.itunes_ext
        .as_ref()
        .and_then(|ext| ext.duration.as_deref())
        .map_or(0, read::duration)
}

/// The YouTube video an item is, if it is one.
fn youtube_video_id(item: &Item) -> Option<String> {
    common_infrastructure::youtube::extract_youtube_video_id(
        item.link.as_deref(),
        item.guid.as_ref().map(|g| g.value.as_str()),
        item.enclosure.as_ref().map(|e| e.url.as_str()),
    )
}

fn enclosure_type(item: &Item) -> Option<String> {
    item.enclosure
        .as_ref()
        .map(|enclosure| enclosure.mime_type.trim().to_ascii_lowercase())
        .filter(|mime| !mime.is_empty())
}

#[cfg(test)]
mod tests {
    use super::{FeedFetcher, HttpFeedFetcher, enclosure_type, moved_permanently};
    use common_infrastructure::config::EnvironmentService;
    use reqwest::StatusCode;
    use std::sync::Arc;

    /// Serves `/feed.xml`, `/moved` (301 → feed), `/twice` (308 → 301 →
    /// feed) and `/tracked` (301 → 302 → feed) on its own thread (the
    /// fetcher uses blocking HTTP); returns the base URL.
    fn serve() -> String {
        use axum::http::{StatusCode as S, header::LOCATION};
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .unwrap();
            runtime.block_on(async move {
                let to = |status: S, location: &'static str| {
                    move || async move { (status, [(LOCATION, location)]) }
                };
                let app = axum::Router::new()
                    .route("/feed.xml", axum::routing::get(|| async { "<rss/>" }))
                    .route(
                        "/agent",
                        axum::routing::get(|headers: axum::http::HeaderMap| async move {
                            headers["user-agent"].to_str().unwrap().to_string()
                        }),
                    )
                    .route(
                        "/moved",
                        axum::routing::get(to(S::MOVED_PERMANENTLY, "/feed.xml")),
                    )
                    .route(
                        "/twice",
                        axum::routing::get(to(S::PERMANENT_REDIRECT, "/moved")),
                    )
                    .route(
                        "/tracked",
                        axum::routing::get(to(S::MOVED_PERMANENTLY, "/hop")),
                    )
                    .route("/hop", axum::routing::get(to(S::FOUND, "/feed.xml")));
                let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
                tx.send(listener.local_addr().unwrap()).unwrap();
                let _ = axum::serve(listener, app).await;
            });
        });
        format!("http://{}", rx.recv().unwrap())
    }

    fn fetcher() -> HttpFeedFetcher {
        let mut environment = EnvironmentService::new();
        environment.proxy_url = None;
        HttpFeedFetcher::new(Arc::new(environment), Arc::new("Test/1".to_string()))
    }

    #[test]
    fn the_fetcher_tells_a_move_from_a_detour() {
        let base = serve();
        let fetch = |path: &str| fetcher().fetch(&format!("{base}{path}")).unwrap();

        let direct = fetch("/feed.xml");
        assert_eq!(direct.content, "<rss/>");
        assert!(!direct.moved_permanently);

        for path in ["/moved", "/twice"] {
            let moved = fetch(path);
            assert_eq!(moved.url, format!("{base}/feed.xml"), "{path}");
            assert!(moved.moved_permanently, "{path}");
        }

        let tracked = fetch("/tracked");
        assert_eq!(tracked.url, format!("{base}/feed.xml"));
        assert!(!tracked.moved_permanently);
    }

    #[test]
    fn a_feed_is_asked_for_with_the_configured_user_agent() {
        let seen = fetcher().fetch(&format!("{}/agent", serve())).unwrap();
        assert_eq!(seen.content, "Test/1");
    }

    #[test]
    fn keeps_the_enclosure_type_the_feed_states() {
        let channel = rss::Channel::read_from(
            br#"<rss version="2.0"><channel><title>t</title><link>l</link><description>d</description>
            <item><title>Video</title><enclosure url="https://x.example/e/1" length="1" type="Video/MP4 "/></item>
            <item><title>Untyped</title><enclosure url="https://x.example/e/2" length="1" type=""/></item>
            <item><title>None</title></item>
            </channel></rss>"# as &[u8],
        )
        .unwrap();
        let types: Vec<_> = channel.items().iter().map(enclosure_type).collect();
        assert_eq!(types, vec![Some("video/mp4".to_string()), None, None]);
    }

    #[test]
    fn only_permanent_redirects_move_a_feed() {
        assert!(!moved_permanently(&[]));
        assert!(moved_permanently(&[StatusCode::MOVED_PERMANENTLY]));
        assert!(moved_permanently(&[
            StatusCode::PERMANENT_REDIRECT,
            StatusCode::MOVED_PERMANENTLY
        ]));
        assert!(!moved_permanently(&[StatusCode::FOUND]));
        assert!(!moved_permanently(&[StatusCode::TEMPORARY_REDIRECT]));
        // A tracking hop in the chain: the final URL may be short-lived.
        assert!(!moved_permanently(&[
            StatusCode::MOVED_PERMANENTLY,
            StatusCode::FOUND
        ]));
    }
}
