//! The catalog's API against the database.

#[cfg(test)]
mod tests {

    use crate::test_support::tests::test_connection as get_connection;
    use crate::test_support::tests::{app_state, handle_test_startup};
    use diesel::{ExpressionMethods, QueryDsl, RunQueryDsl};
    use podfetch_persistence::schema::podcast_episodes::dsl as pe;
    use uuid::Uuid;

    fn podcast(name: &str) -> Uuid {
        let id = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                name,
                &format!("dir-{name}"),
                &format!("https://example.com/{name}.xml"),
                "http://localhost:8080/ui/default.jpg",
                name,
            )
            .unwrap()
            .id;
        Uuid::parse_str(&id).unwrap()
    }

    fn episode(podcast_id: Uuid, key: &str, date: &str) -> Uuid {
        let id = Uuid::now_v7();
        diesel::insert_into(pe::podcast_episodes)
            .values((
                pe::id.eq(id.to_string()),
                pe::podcast_id.eq(podcast_id.to_string()),
                pe::episode_id.eq(key.to_string()),
                pe::name.eq(key.to_string()),
                pe::url.eq(format!("https://example.com/{key}.mp3")),
                pe::date_of_recording.eq(date.to_string()),
                pe::image_url.eq("http://localhost:8080/ui/default.jpg".to_string()),
                pe::total_time.eq(60),
                pe::description.eq("catalog test".to_string()),
                pe::guid.eq(format!("guid-{key}")),
                pe::episode_numbering_processed.eq(false),
            ))
            .execute(&mut get_connection())
            .unwrap();
        id
    }

    /// The names of the found episodes, in the order of the response.
    async fn search(server: &axum_test::TestServer, text: &str) -> Vec<String> {
        let response = server.get(&format!("/api/v1/podcasts/{text}/query")).await;
        assert_eq!(response.status_code(), 200);
        response
            .json::<serde_json::Value>()
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["name"].as_str().unwrap().to_owned())
            .collect()
    }

    fn describe(id: Uuid, name: &str, description: &str) {
        diesel::update(pe::podcast_episodes.filter(pe::id.eq(id.to_string())))
            .set((pe::name.eq(name), pe::description.eq(description)))
            .execute(&mut get_connection())
            .unwrap();
    }

    #[tokio::test]
    async fn the_search_finds_text_inside_words_with_hits_in_the_name_first() {
        let ts = handle_test_startup().await;
        let podcast = podcast("Search");
        let add = |key: &str, date: &str, name: &str, description: &str| {
            let id = episode(podcast, key, date);
            describe(id, name, description);
            id
        };
        add(
            "s1",
            "2026-01-01",
            "Cybersicherheit im Alltag",
            "Ein Gespraech",
        );
        add(
            "s2",
            "2026-03-01",
            "Neues vom Tage",
            "Es geht um SICHERHEIT und mehr",
        );
        add("s3", "2026-02-01", "Sicherheit zuerst", "Ein Gespraech");
        add("s4", "2026-04-01", "Kochen", "Nudeln");

        assert_eq!(
            search(&ts.test_server, "sicherheit").await,
            [
                "Sicherheit zuerst",
                "Cybersicherheit im Alltag",
                "Neues vom Tage"
            ]
        );
        // Shorter than a trigram.
        assert_eq!(search(&ts.test_server, "nu").await, ["Kochen"]);
        assert!(search(&ts.test_server, "quantenphysik").await.is_empty());
    }

    #[tokio::test]
    async fn the_search_follows_changed_and_deleted_episodes() {
        let ts = handle_test_startup().await;
        let podcast = podcast("Search changes");
        let id = episode(podcast, "c1", "2026-01-01");
        describe(id, "Alter Titel", "Zwetschgenkuchen");
        assert_eq!(search(&ts.test_server, "zwetschge").await, ["Alter Titel"]);

        describe(id, "Neuer Titel", "Apfelstrudel");
        assert!(search(&ts.test_server, "zwetschge").await.is_empty());
        assert_eq!(search(&ts.test_server, "strudel").await, ["Neuer Titel"]);

        diesel::delete(pe::podcast_episodes.filter(pe::id.eq(id.to_string())))
            .execute(&mut get_connection())
            .unwrap();
        assert!(search(&ts.test_server, "strudel").await.is_empty());
    }

    #[tokio::test]
    async fn a_search_that_matches_almost_everything_stays_small() {
        let ts = handle_test_startup().await;
        let podcast = podcast("Search limit");
        for n in 0..105 {
            describe(
                episode(podcast, &format!("l{n}"), &format!("2026-01-01T00:{n:03}")),
                &format!("Folge {n}"),
                "Rhabarber",
            );
        }

        let found = search(&ts.test_server, "rhabarber").await;

        assert_eq!(found.len(), 100);
        assert_eq!(found[0], "Folge 104", "the newest come first");
    }

    #[tokio::test]
    async fn answers_what_other_contexts_ask() {
        let _ts = handle_test_startup().await;
        let catalog = app_state().catalog;
        let podcast_id = podcast("api");
        let other = podcast("other");
        let old = episode(podcast_id, "old", "2026-01-01T00:00:00Z");
        let middle = episode(podcast_id, "middle", "2026-02-01T00:00:00Z");
        let new = episode(podcast_id, "new", "2026-03-01T00:00:00Z");
        episode(other, "foreign", "2026-04-01T00:00:00Z");

        let found = catalog.podcast(podcast_id).unwrap().unwrap();
        assert_eq!(found.name, "api");
        assert_eq!(
            catalog
                .podcast_by_feed("https://example.com/api.xml")
                .unwrap()
                .map(|p| p.id),
            Some(podcast_id)
        );
        assert!(catalog.podcast(Uuid::now_v7()).unwrap().is_none());
        assert!(
            catalog
                .podcast_by_feed("https://example.com/unknown.xml")
                .unwrap()
                .is_none()
        );

        assert_eq!(catalog.episode(middle).unwrap().unwrap().name, "middle");
        assert!(catalog.episode(Uuid::now_v7()).unwrap().is_none());

        let mut all: Vec<Uuid> = catalog
            .episodes_of_podcast(podcast_id)
            .unwrap()
            .into_iter()
            .map(|e| e.id)
            .collect();
        all.sort();
        let mut expected = vec![old, middle, new];
        expected.sort();
        assert_eq!(all, expected, "only the podcast's own episodes");

        let latest: Vec<Uuid> = catalog
            .latest_episodes(podcast_id, 2)
            .unwrap()
            .into_iter()
            .map(|e| e.id)
            .collect();
        assert_eq!(latest, [new, middle], "newest first, at most n");
    }

    // ── Feed refresh ────────────────────────────────────────────────────

    use common_infrastructure::error::CustomError;
    use podfetch_catalog::feed::{FeedFetcher, FeedSync, FetchedFeed};
    use std::collections::HashMap;
    use std::sync::{Arc, Mutex};

    /// Serves feeds by URL; they can change between refreshes, and a URL
    /// can redirect (permanently or not) to another one.
    #[derive(Default)]
    struct Feeds {
        content: Mutex<HashMap<String, String>>,
        redirects: Mutex<HashMap<String, (String, bool)>>,
    }

    impl Feeds {
        fn set(&self, url: &str, xml: String) {
            self.content.lock().unwrap().insert(url.to_string(), xml);
        }

        fn redirect(&self, from: &str, to: &str, permanently: bool) {
            self.redirects
                .lock()
                .unwrap()
                .insert(from.to_string(), (to.to_string(), permanently));
        }
    }

    impl FeedFetcher for Feeds {
        fn fetch(&self, feed_url: &str) -> Result<FetchedFeed, CustomError> {
            let (url, moved_permanently) = self
                .redirects
                .lock()
                .unwrap()
                .get(feed_url)
                .cloned()
                .unwrap_or_else(|| (feed_url.to_string(), false));
            let content = self
                .content
                .lock()
                .unwrap()
                .get(&url)
                .cloned()
                .ok_or_else(|| {
                    CustomError::from(common_infrastructure::error::CustomErrorInner::NotFound(
                        common_infrastructure::error::ErrorSeverity::Warning,
                    ))
                })?;
            Ok(FetchedFeed {
                url,
                content,
                moved_permanently,
            })
        }
    }

    fn rss(channel_extra: &str, items: &str) -> String {
        format!(
            r#"<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">
<channel><title>Sync</title><link>https://example.com</link><description>About sync</description>
<language>de</language><itunes:author>Author</itunes:author><itunes:category text="Tech"/>
{channel_extra}{items}</channel></rss>"#
        )
    }

    fn item(guid: &str, title: &str, extra: &str) -> String {
        format!(
            r#"<item><title>{title}</title><guid>{guid}</guid><pubDate>Thu, 02 Jan 2025 10:00:00 +0000</pubDate>
<enclosure url="https://example.com/{guid}.mp3" type="audio/mpeg" length="1"/>{extra}</item>"#
        )
    }

    const FEED: &str = "https://example.com/sync.xml";

    fn sync_fixture() -> (
        FeedSync,
        Arc<Feeds>,
        podfetch_catalog::domain::podcast::Podcast,
    ) {
        let feeds = Arc::new(Feeds::default());
        let sync = FeedSync::new(crate::test_support::tests::test_database(), feeds.clone());
        let podcast_id = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                "sync",
                "dir-sync",
                FEED,
                "http://localhost:8080/ui/default.jpg",
                "sync",
            )
            .unwrap()
            .id;
        let podcast = app_state()
            .catalog
            .podcast(Uuid::parse_str(&podcast_id).unwrap())
            .unwrap()
            .unwrap();
        (sync, feeds, podcast)
    }

    #[tokio::test]
    async fn a_refresh_adds_new_episodes_and_reports_what_others_need() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        feeds.set(
            FEED,
            rss(
                r#"<itunes:image href="https://example.com/cover.jpg"/>"#,
                &[
                    item(
                        "g1",
                        "First",
                        r#"<itunes:duration>1:30</itunes:duration><itunes:image href="https://example.com/e1.jpg"/>
<podcast:transcript url="https://example.com/g1.vtt" type="text/vtt" language="de"/>"#,
                    ),
                    item("g2", "Second", ""),
                    r#"<item><title>No enclosure</title><guid>g3</guid></item>"#.to_string(),
                ]
                .concat(),
            ),
        );

        let report = sync.sync(&podcast).unwrap();

        let mut names: Vec<String> = report.inserted.iter().map(|e| e.name.clone()).collect();
        names.sort();
        assert_eq!(
            names,
            ["First", "Second"],
            "items without enclosure are skipped"
        );
        let first = report.inserted.iter().find(|e| e.guid == "g1").unwrap();
        assert_eq!(first.total_time, 90);
        assert_eq!(first.image_url, "https://example.com/e1.jpg");
        assert_eq!(first.url, "https://example.com/g1.mp3");
        assert_eq!(first.date_of_recording, "2025-01-02T10:00:00+00:00");
        assert_eq!(report.transcripts.len(), 1);
        assert_eq!(report.transcripts[0].0, first.id);
        assert_eq!(report.transcripts[0].1[0].url, "https://example.com/g1.vtt");
        assert_eq!(
            report.new_cover.as_deref(),
            Some("https://example.com/cover.jpg"),
            "the podcast had only the default cover"
        );

        let stored = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
        assert_eq!(stored.author.as_deref(), Some("Author"));
        assert_eq!(stored.keywords.as_deref(), Some("Tech"));
        assert_eq!(stored.language.as_deref(), Some("de"));
        assert_eq!(stored.original_image_url, "https://example.com/cover.jpg");
    }

    #[tokio::test]
    async fn a_second_refresh_updates_known_episodes_only() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        feeds.set(FEED, rss("", &item("g1", "First", "")));
        sync.sync(&podcast).unwrap();
        let podcast = app_state().catalog.podcast(podcast.id).unwrap().unwrap();

        feeds.set(
            FEED,
            rss(
                "",
                &item(
                    "g1",
                    "First, renamed",
                    r#"<podcast:transcript url="https://example.com/g1.srt" type="application/srt"/>"#,
                ),
            ),
        );
        let report = sync.sync(&podcast).unwrap();

        assert!(report.inserted.is_empty());
        assert_eq!(report.new_cover, None);
        let episodes = app_state().catalog.episodes_of_podcast(podcast.id).unwrap();
        assert_eq!(episodes.len(), 1);
        assert_eq!(episodes[0].name, "First, renamed");
        assert_eq!(
            report.transcripts,
            [(
                episodes[0].id,
                vec![podfetch_catalog::feed::FeedTranscript {
                    url: "https://example.com/g1.srt".into(),
                    mime_type: "application/srt".into(),
                    language: None,
                }]
            )],
            "tags of known episodes are reported too"
        );
    }

    #[tokio::test]
    async fn a_refresh_corrects_the_dates_of_known_episodes() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        let feed = |dates: [&str; 3]| {
            let items: String = ["g1", "g2", "g3"]
                .iter()
                .zip(dates)
                .map(|(guid, date)| {
                    item(guid, guid, "").replace("Thu, 02 Jan 2025 10:00:00 +0000", date)
                })
                .collect();
            rss("", &items)
        };
        // What older versions stored for a date they could not read.
        let made_up = "Fri, 01 Jan 2021 00:00:00 +0000";
        feeds.set(
            FEED,
            feed([made_up, made_up, "Thu, 02 Jan 2025 10:00:00 +0000"]),
        );
        sync.sync(&podcast).unwrap();

        feeds.set(
            FEED,
            feed(["Sat, 14 Nov 2026 17:08:57 UTC", "someday", "someday"]),
        );
        sync.sync(&podcast).unwrap();

        let episodes = app_state().catalog.episodes_of_podcast(podcast.id).unwrap();
        let date_of = |guid: &str| {
            let episode = episodes.iter().find(|e| e.guid == guid).unwrap();
            episode.date_of_recording.as_str()
        };
        assert_eq!(date_of("g1"), "2026-11-14T17:08:57+00:00");
        assert_eq!(date_of("g2"), "", "the made-up date is gone");
        assert_eq!(
            date_of("g3"),
            "2025-01-02T10:00:00+00:00",
            "a real date stays"
        );
    }

    #[tokio::test]
    async fn a_new_feed_url_is_followed() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        feeds.set(FEED, rss("", &item("g1", "First", "")));
        sync.sync(&podcast).unwrap();
        let podcast = app_state().catalog.podcast(podcast.id).unwrap().unwrap();

        // The old feed announces its new home; its items carry new
        // enclosure URLs.
        feeds.set(
            FEED,
            rss(
                "<itunes:new-feed-url>https://example.com/moved.xml</itunes:new-feed-url>",
                &item("g1", "First", "").replace("g1.mp3", "moved/g1.mp3"),
            ),
        );
        sync.sync(&podcast).unwrap();

        let stored = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
        assert_eq!(stored.rssfeed, "https://example.com/moved.xml");
        let episodes = app_state().catalog.episodes_of_podcast(podcast.id).unwrap();
        assert_eq!(episodes[0].url, "https://example.com/moved/g1.mp3");
    }

    #[tokio::test]
    async fn an_invalid_feed_is_a_bad_request() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        feeds.set(FEED, "<html>not a feed</html>".to_string());

        let err = sync.sync(&podcast).unwrap_err();

        assert!(
            matches!(
                err.inner,
                common_infrastructure::error::CustomErrorInner::BadRequest(..)
            ),
            "{err:?}"
        );
        assert!(
            app_state()
                .catalog
                .episodes_of_podcast(podcast.id)
                .unwrap()
                .is_empty()
        );
    }

    #[tokio::test]
    async fn a_feed_that_moved_permanently_is_stored_under_its_new_url() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        let moved = "https://example.com/new-home.xml";
        feeds.set(
            moved,
            rss("", &item("g1", "First", "").replace("g1.mp3", "new/g1.mp3")),
        );
        feeds.redirect(FEED, moved, true);

        sync.sync(&podcast).unwrap();

        let stored = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
        assert_eq!(stored.rssfeed, moved);
        let episodes = app_state().catalog.episodes_of_podcast(podcast.id).unwrap();
        assert_eq!(episodes[0].url, "https://example.com/new/g1.mp3");
    }

    /// The podcast stays known under the URL it moved away from.
    fn assert_known_as(feed_url: &str, podcast: Uuid) {
        let found = app_state().catalog.podcast_by_feed(feed_url).unwrap();
        assert_eq!(found.map(|found| found.id), Some(podcast), "{feed_url}");
    }

    #[tokio::test]
    async fn a_podcast_that_moved_is_still_known_under_its_old_feed_urls() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        let second = "https://example.com/second.xml";
        let third = "https://example.com/third.xml";
        feeds.redirect(FEED, second, true);
        feeds.set(second, rss("", ""));
        sync.sync(&podcast).unwrap();
        // The second move is announced in the feed instead.
        let podcast = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
        feeds.set(
            second,
            rss(
                &format!("<itunes:new-feed-url>{third}</itunes:new-feed-url>"),
                "",
            ),
        );
        sync.sync(&podcast).unwrap();

        for url in [FEED, second, third] {
            assert_known_as(url, podcast.id);
        }

        // Back to where it came from.
        let podcast = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
        assert_eq!(podcast.rssfeed, third);
        feeds.redirect(third, FEED, true);
        feeds.redirect(FEED, FEED, false);
        feeds.set(FEED, rss("", ""));
        sync.sync(&podcast).unwrap();

        let stored = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
        assert_eq!(stored.rssfeed, FEED);
        assert_known_as(third, podcast.id);
    }

    #[tokio::test]
    async fn a_temporary_redirect_keeps_the_feed_url() {
        let _ts = handle_test_startup().await;
        let (sync, feeds, podcast) = sync_fixture();
        let detour = "https://tracker.example.com/feed.xml";
        feeds.set(detour, rss("", &item("g1", "First", "")));
        feeds.redirect(FEED, detour, false);

        sync.sync(&podcast).unwrap();

        let stored = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
        assert_eq!(stored.rssfeed, FEED);
        assert_eq!(
            app_state()
                .catalog
                .episodes_of_podcast(podcast.id)
                .unwrap()
                .len(),
            1
        );
    }

    // ── Subscribing ─────────────────────────────────────────────────────

    use common_infrastructure::error::CustomErrorInner;
    use podfetch_catalog::subscribe::{PodcastStorage, SubscribeRequest, Subscriptions};

    /// Records what the media library is asked to store.
    #[derive(Default)]
    struct Storage {
        directories: Mutex<Vec<bool>>,
        covers: Mutex<Vec<(Uuid, String)>>,
    }

    impl PodcastStorage for Storage {
        fn create_directory(
            &self,
            channel: &rss::Channel,
            directory_id_known: bool,
        ) -> Result<String, CustomError> {
            self.directories.lock().unwrap().push(directory_id_known);
            Ok(format!("podcasts/{}", channel.title()))
        }

        fn store_cover(
            &self,
            podcast: &podfetch_catalog::domain::podcast::Podcast,
        ) -> Result<(), CustomError> {
            self.covers
                .lock()
                .unwrap()
                .push((podcast.id, podcast.image_url.clone()));
            Ok(())
        }
    }

    const NEW_FEED: &str = "https://example.com/new.xml";

    fn subscribe_fixture(limit: u32) -> (Subscriptions, Arc<Feeds>, Arc<Storage>) {
        let feeds = Arc::new(Feeds::default());
        let storage = Arc::new(Storage::default());
        let subscriptions = Subscriptions::new(
            crate::test_support::tests::test_database(),
            feeds.clone(),
            storage.clone(),
            limit,
        );
        (subscriptions, feeds, storage)
    }

    fn user(name: &str) -> Uuid {
        podfetch_identity::services::user_auth::service::UserAuthService::new(
            Arc::new(
                podfetch_identity::persistence::adapters::UserAdminRepositoryImpl::new(
                    crate::test_support::tests::test_database(),
                ),
            ),
            Arc::new(common_infrastructure::config::EnvironmentService::for_tests()),
        )
        .create_user(name.to_string(), "user".to_string(), None, false)
        .unwrap()
        .id
    }

    fn request(feed_url: &str) -> SubscribeRequest {
        SubscribeRequest {
            feed_url: feed_url.to_string(),
            ..SubscribeRequest::default()
        }
    }

    #[tokio::test]
    async fn a_feed_is_subscribed_with_what_it_says_about_itself() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, storage) = subscribe_fixture(0);
        let cover = "https://example.com/cover.jpg";
        feeds.set(
            NEW_FEED,
            rss(
                &format!(r#"<itunes:image href="{cover}"/>"#),
                &item("g1", "First", ""),
            ),
        );
        let user = user("subscriber");

        let podcast = subscriptions
            .subscribe(SubscribeRequest {
                added_by: Some(user),
                ..request(NEW_FEED)
            })
            .unwrap();

        assert_eq!(podcast.name, "Sync");
        assert_eq!(podcast.rssfeed, NEW_FEED);
        assert_eq!(podcast.image_url, cover);
        assert_eq!(podcast.original_image_url, cover);
        assert_eq!(podcast.directory_name, "podcasts/Sync");
        assert_eq!(podcast.added_by, Some(user));
        let directory_id: i32 = podcast.directory_id.parse().unwrap();
        assert!((100..10_000_000).contains(&directory_id));
        assert_eq!(*storage.directories.lock().unwrap(), [false]);
        assert_eq!(
            *storage.covers.lock().unwrap(),
            [(podcast.id, cover.to_string())]
        );
        assert_eq!(
            app_state()
                .catalog
                .podcast_by_feed(NEW_FEED)
                .unwrap()
                .map(|p| p.id),
            Some(podcast.id)
        );
        assert!(
            app_state()
                .catalog
                .episodes_of_podcast(podcast.id)
                .unwrap()
                .is_empty(),
            "the episodes come with the first refresh"
        );
    }

    #[tokio::test]
    async fn what_the_directory_knows_wins_over_the_feed() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, storage) = subscribe_fixture(0);
        feeds.set(NEW_FEED, rss("", ""));
        // Another feed with the same directory id is in the catalog already.
        crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database("old", "42", FEED, "", "podcasts/Mine")
            .unwrap();

        let podcast = subscriptions
            .subscribe(SubscribeRequest {
                title: Some("Mine".to_string()),
                image_url: Some("https://example.com/art.jpg".to_string()),
                directory_id: Some(42),
                ..request(NEW_FEED)
            })
            .unwrap();

        assert_eq!(podcast.name, "Mine");
        assert_eq!(podcast.directory_id, "42");
        assert_eq!(podcast.original_image_url, "https://example.com/art.jpg");
        assert_eq!(*storage.directories.lock().unwrap(), [true]);
    }

    #[tokio::test]
    async fn a_feed_without_an_image_gets_the_default_one() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, _storage) = subscribe_fixture(0);
        feeds.set(NEW_FEED, rss("", ""));

        let podcast = subscriptions.subscribe(request(NEW_FEED)).unwrap();

        assert!(common_infrastructure::runtime::is_default_image_url(
            &podcast.image_url
        ));
        assert_eq!(podcast.original_image_url, "");
    }

    #[tokio::test]
    async fn a_feed_already_subscribed_is_a_conflict() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, storage) = subscribe_fixture(0);
        feeds.set(NEW_FEED, rss("", ""));
        subscriptions.subscribe(request(NEW_FEED)).unwrap();

        let err = subscriptions.subscribe(request(NEW_FEED)).unwrap_err();

        assert!(
            matches!(err.inner, CustomErrorInner::Conflict(..)),
            "{err:?}"
        );
        assert_eq!(storage.directories.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn the_old_url_of_a_moved_feed_is_a_conflict() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, storage) = subscribe_fixture(0);
        feeds.set(NEW_FEED, rss("", ""));
        let podcast = subscriptions.subscribe(request(NEW_FEED)).unwrap();
        // The catalog never saw this move, e.g. because it happened before
        // it remembered old URLs.
        let old = "http://example.com/old.xml";
        feeds.redirect(old, NEW_FEED, true);

        for _ in 0..2 {
            let err = subscriptions.subscribe(request(old)).unwrap_err();
            assert!(
                matches!(err.inner, CustomErrorInner::Conflict(..)),
                "{err:?}"
            );
        }

        assert_eq!(storage.directories.lock().unwrap().len(), 1);
        assert_known_as(old, podcast.id);
    }

    #[tokio::test]
    async fn a_feed_that_only_redirects_for_now_is_its_own_podcast() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, _) = subscribe_fixture(0);
        feeds.set(NEW_FEED, rss("", ""));
        subscriptions.subscribe(request(NEW_FEED)).unwrap();
        let other = "https://example.com/other.xml";
        feeds.redirect(other, NEW_FEED, false);

        let podcast = subscriptions.subscribe(request(other)).unwrap();

        assert_eq!(podcast.rssfeed, other);
    }

    #[tokio::test]
    async fn an_invalid_feed_is_not_subscribed() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, storage) = subscribe_fixture(0);
        feeds.set(NEW_FEED, "<html>not a feed</html>".to_string());

        let err = subscriptions.subscribe(request(NEW_FEED)).unwrap_err();

        assert!(
            matches!(err.inner, CustomErrorInner::BadRequest(..)),
            "{err:?}"
        );
        assert!(
            app_state()
                .catalog
                .podcast_by_feed(NEW_FEED)
                .unwrap()
                .is_none()
        );
        assert!(storage.directories.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn users_subscribe_within_their_limit() {
        let _ts = handle_test_startup().await;
        let (subscriptions, feeds, _storage) = subscribe_fixture(1);
        feeds.set(NEW_FEED, rss("", ""));
        let user = user("limited");

        subscriptions.ensure_can_add(user, false, 1).unwrap();
        subscriptions
            .subscribe(SubscribeRequest {
                added_by: Some(user),
                ..request(NEW_FEED)
            })
            .unwrap();

        let err = subscriptions.ensure_can_add(user, false, 1).unwrap_err();
        assert!(
            matches!(err.inner, CustomErrorInner::BadRequest(..)),
            "{err:?}"
        );
        subscriptions.ensure_can_add(user, true, 1).unwrap();
        subscriptions
            .ensure_can_add(Uuid::now_v7(), false, 1)
            .unwrap();

        let (closed, _, _) = subscribe_fixture(0);
        let err = closed.ensure_can_add(user, false, 1).unwrap_err();
        assert!(
            matches!(err.inner, CustomErrorInner::Forbidden(..)),
            "{err:?}"
        );
    }

    mod duration_limits {
        use super::*;
        use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
        use podfetch_catalog::domain::visibility::{DurationLimits, HiddenReason};
        use podfetch_catalog::feed::duration_filter::{
            DurationFilter, DurationLimitSource, VideoDurations,
        };
        use podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository;

        const SHORT: &str = "yt:video:SHORT000001";
        const LONG: &str = "yt:video:LONGVID0001";
        const BROKEN: &str = "yt:video:BROKEN00001";

        struct Fixed(DurationLimits);
        impl DurationLimitSource for Fixed {
            fn limits(&self, _: Uuid) -> Result<DurationLimits, CustomError> {
                Ok(self.0)
            }
        }

        /// Knows the length of some videos, fails for the rest, and counts
        /// what it was asked.
        #[derive(Default)]
        struct Videos {
            asked: Mutex<Vec<String>>,
            working: Mutex<bool>,
        }
        impl Videos {
            fn working() -> Arc<Self> {
                Arc::new(Self {
                    asked: Mutex::default(),
                    working: Mutex::new(true),
                })
            }
            fn times_asked(&self, video_id: &str) -> usize {
                self.asked
                    .lock()
                    .unwrap()
                    .iter()
                    .filter(|asked| *asked == video_id)
                    .count()
            }
        }
        impl VideoDurations for Videos {
            fn seconds(&self, video_id: &str) -> Result<Option<u32>, CustomError> {
                self.asked.lock().unwrap().push(video_id.to_owned());
                match video_id {
                    "SHORT000001" => Ok(Some(45)),
                    "LONGVID0001" => Ok(Some(1800)),
                    "BROKEN00001" if *self.working.lock().unwrap() => Ok(Some(900)),
                    _ => Err(common_infrastructure::error::CustomErrorInner::Unknown(
                        common_infrastructure::error::ErrorSeverity::Warning,
                    )
                    .into()),
                }
            }
        }

        fn five_minutes() -> DurationLimits {
            DurationLimits {
                min_seconds: Some(300),
                max_seconds: None,
            }
        }

        fn limited_fixture(
            limits: DurationLimits,
            videos: Arc<Videos>,
        ) -> (
            FeedSync,
            Arc<Feeds>,
            podfetch_catalog::domain::podcast::Podcast,
        ) {
            let (sync, feeds, podcast) = sync_fixture();
            let sync = sync.with_duration_filter(DurationFilter {
                limits: Arc::new(Fixed(limits)),
                durations: videos,
            });
            (sync, feeds, podcast)
        }

        fn episodes() -> DieselPodcastEpisodeRepository {
            DieselPodcastEpisodeRepository::new(crate::test_support::tests::test_database())
        }

        #[tokio::test]
        async fn a_short_new_video_is_hidden_and_neither_reported_nor_listed() {
            let _ts = handle_test_startup().await;
            let videos = Videos::working();
            let (sync, feeds, podcast) = limited_fixture(five_minutes(), videos);
            feeds.set(
                FEED,
                rss(
                    "",
                    &[item(SHORT, "A Short", ""), item(LONG, "A Talk", "")].concat(),
                ),
            );

            let report = sync.sync(&podcast).unwrap();

            let names: Vec<_> = report.inserted.iter().map(|e| e.name.as_str()).collect();
            assert_eq!(names, ["A Talk"], "only the long video is announced");
            assert_eq!(report.hidden, 1);
            assert_eq!(report.inserted[0].total_time, 1800, "its length is kept");

            let short = episodes().find_by_guid(SHORT).unwrap().unwrap();
            assert_eq!(short.hidden_reason, Some(HiddenReason::TooShort));
            assert_eq!(short.total_time, 45);
            let listed: Vec<_> = episodes()
                .find_by_podcast_id(podcast.id)
                .unwrap()
                .into_iter()
                .map(|e| e.name)
                .collect();
            assert_eq!(listed, ["A Talk"], "the Short is not in the listings");
            assert_eq!(episodes().get_total_episode_count(podcast.id).unwrap(), 1);
            assert_eq!(
                episodes()
                    .get_last_n_episodes(podcast.id, 10)
                    .unwrap()
                    .len(),
                1,
                "nor among what is downloaded automatically"
            );
        }

        #[tokio::test]
        async fn a_hidden_video_is_not_asked_for_again() {
            let _ts = handle_test_startup().await;
            let videos = Videos::working();
            let (sync, feeds, podcast) = limited_fixture(five_minutes(), videos.clone());
            feeds.set(FEED, rss("", &item(SHORT, "A Short", "")));

            sync.sync(&podcast).unwrap();
            let podcast = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
            let again = sync.sync(&podcast).unwrap();

            assert_eq!(videos.times_asked("SHORT000001"), 1);
            assert_eq!(again.hidden, 0, "it is known, not new");
            assert!(again.inserted.is_empty());
            assert_eq!(
                episodes()
                    .find_by_guid(SHORT)
                    .unwrap()
                    .unwrap()
                    .hidden_reason,
                Some(HiddenReason::TooShort),
                "and a refresh does not show it again"
            );
        }

        #[tokio::test]
        async fn a_video_whose_length_is_unavailable_waits_for_the_next_refresh() {
            let _ts = handle_test_startup().await;
            let videos = Videos::working();
            *videos.working.lock().unwrap() = false;
            let (sync, feeds, podcast) = limited_fixture(five_minutes(), videos.clone());
            feeds.set(FEED, rss("", &item(BROKEN, "Broken", "")));

            let first = sync.sync(&podcast).unwrap();
            assert!(first.inserted.is_empty());
            assert!(
                episodes().find_by_guid(BROKEN).unwrap().is_none(),
                "not in the catalog yet, so nothing is lost"
            );

            *videos.working.lock().unwrap() = true;
            let podcast = app_state().catalog.podcast(podcast.id).unwrap().unwrap();
            let second = sync.sync(&podcast).unwrap();
            assert_eq!(second.inserted.len(), 1);
            assert_eq!(second.inserted[0].total_time, 900);
        }

        #[tokio::test]
        async fn without_limits_every_video_is_new_and_yt_dlp_is_not_asked() {
            let _ts = handle_test_startup().await;
            let videos = Videos::working();
            let (sync, feeds, podcast) = limited_fixture(DurationLimits::default(), videos.clone());
            feeds.set(FEED, rss("", &item(SHORT, "A Short", "")));

            let report = sync.sync(&podcast).unwrap();

            assert_eq!(report.inserted.len(), 1);
            assert_eq!(report.hidden, 0);
            assert!(videos.asked.lock().unwrap().is_empty());
        }

        #[tokio::test]
        async fn a_feed_that_states_the_length_needs_no_yt_dlp() {
            let _ts = handle_test_startup().await;
            let videos = Videos::working();
            let (sync, feeds, podcast) = limited_fixture(five_minutes(), videos.clone());
            feeds.set(
                FEED,
                rss(
                    "",
                    &[
                        item(
                            "plain-short",
                            "Jingle",
                            "<itunes:duration>0:40</itunes:duration>",
                        ),
                        item(
                            "plain-long",
                            "Show",
                            "<itunes:duration>45:00</itunes:duration>",
                        ),
                    ]
                    .concat(),
                ),
            );

            let report = sync.sync(&podcast).unwrap();

            let names: Vec<_> = report.inserted.iter().map(|e| e.name.as_str()).collect();
            assert_eq!(names, ["Show"]);
            assert!(videos.asked.lock().unwrap().is_empty());
        }

        fn settings_with(
            podcast_id: &str,
            min: Option<i32>,
            max: Option<i32>,
        ) -> crate::podcast_settings::PodcastSetting {
            crate::podcast_settings::PodcastSetting {
                podcast_id: podcast_id.to_owned(),
                replacement_strategy: "replace-with-dash".to_owned(),
                episode_format: "{episodeTitle}".to_owned(),
                podcast_format: "{podcastTitle}".to_owned(),
                nfo_format: "off".to_owned(),
                cover_filename: "cover".to_owned(),
                podcast_prefill: 5,
                min_duration_seconds: min,
                max_duration_seconds: max,
                ..Default::default()
            }
        }

        #[tokio::test]
        async fn lowering_the_minimum_shows_hidden_episodes_again() {
            let ts = handle_test_startup().await;
            let (sync, feeds, podcast) = limited_fixture(five_minutes(), Videos::working());
            feeds.set(FEED, rss("", &item(SHORT, "A Short", "")));
            sync.sync(&podcast).unwrap();
            assert!(
                episodes()
                    .find_by_podcast_id(podcast.id)
                    .unwrap()
                    .is_empty()
            );
            let id = podcast.id.to_string();

            let still_too_long = ts
                .test_server
                .put(&format!("/api/v1/podcasts/{id}/settings"))
                .json(&settings_with(&id, Some(60), None))
                .await;
            assert_eq!(still_too_long.status_code(), 200);
            assert!(
                episodes()
                    .find_by_podcast_id(podcast.id)
                    .unwrap()
                    .is_empty(),
                "45 seconds is still under a minute"
            );

            let allowed = ts
                .test_server
                .put(&format!("/api/v1/podcasts/{id}/settings"))
                .json(&settings_with(&id, Some(30), None))
                .await;
            assert_eq!(allowed.status_code(), 200);
            let shown = episodes().find_by_podcast_id(podcast.id).unwrap();
            assert_eq!(shown.len(), 1);
            assert_eq!(shown[0].hidden_reason, None);
        }

        #[tokio::test]
        async fn limits_that_exclude_everything_are_refused_and_not_saved() {
            let ts = handle_test_startup().await;
            let (_, _, podcast) = sync_fixture();
            let id = podcast.id.to_string();
            let url = format!("/api/v1/podcasts/{id}/settings");
            let saved = ts
                .test_server
                .put(&url)
                .json(&settings_with(&id, Some(60), None))
                .await;
            assert_eq!(saved.status_code(), 200);

            let backwards = ts
                .test_server
                .put(&url)
                .json(&settings_with(&id, Some(600), Some(60)))
                .await;

            assert_eq!(backwards.status_code(), 400);
            let stored = ts
                .test_server
                .get(&url)
                .await
                .json::<crate::podcast_settings::PodcastSetting>();
            assert_eq!(
                stored.min_duration_seconds,
                Some(60),
                "the refused limits were not stored"
            );
            assert_eq!(stored.max_duration_seconds, None);
        }
    }
}
