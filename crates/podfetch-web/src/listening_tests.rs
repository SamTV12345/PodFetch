//! Listening behaviour that needs the whole application: progress against
//! catalog episodes, the timeline composition and the user cleanup.

#[cfg(test)]
mod tests {

    use crate::test_support::tests::ENVIRONMENT_SERVICE;
    use crate::test_support::tests::test_connection as get_connection;
    use crate::test_support::tests::{app_state, handle_test_startup};
    use diesel::{ExpressionMethods, RunQueryDsl};
    use podfetch_identity::events::UserDeleted;
    use podfetch_kernel::UserId;
    use podfetch_library::domain::episode_triage::TriageStatus;
    use podfetch_listening::domain::episode::{EpisodeRepository, Listener};
    use podfetch_listening::handlers::CLEANUP_ON_USER_DELETED;
    use podfetch_persistence::schema::podcast_episodes::dsl as pe;
    use serde_json::{Value, json};
    use std::time::Duration;
    use uuid::Uuid;

    fn admin() -> (Uuid, String) {
        let username = ENVIRONMENT_SERVICE
            .username
            .clone()
            .unwrap_or_else(|| "postgres".to_string());
        let id = app_state()
            .user_auth_service
            .find_by_username(&username)
            .unwrap()
            .id;
        (id, username)
    }

    fn podcast(name: &str) -> String {
        crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                name,
                &format!("dir-{name}"),
                &format!("https://example.com/{name}.xml"),
                "http://localhost:8080/ui/default.jpg",
                name,
            )
            .unwrap()
            .id
    }

    /// An episode of 100 seconds recorded on `date`.
    fn episode(podcast_id: &str, key: &str, date: &str) {
        diesel::insert_into(pe::podcast_episodes)
            .values((
                pe::id.eq(Uuid::now_v7().to_string()),
                pe::podcast_id.eq(podcast_id.to_string()),
                pe::episode_id.eq(key.to_string()),
                pe::name.eq(key.to_string()),
                pe::url.eq(format!("https://example.com/{key}.mp3")),
                pe::date_of_recording.eq(date.to_string()),
                pe::image_url.eq("http://localhost:8080/ui/default.jpg".to_string()),
                pe::total_time.eq(100),
                pe::description.eq("listening test".to_string()),
                pe::guid.eq(format!("guid-{key}")),
                pe::episode_numbering_processed.eq(false),
            ))
            .execute(&mut get_connection())
            .unwrap();
    }

    async fn listen(server: &axum_test::TestServer, key: &str, seconds: i32) {
        let response = server
            .post("/api/v1/podcasts/episode")
            .json(&json!({ "podcastEpisodeId": key, "time": seconds }))
            .await;
        assert_eq!(response.status_code(), 200);
    }

    fn keys(items: &[Value], pointer: &str) -> Vec<String> {
        items
            .iter()
            .map(|item| item.pointer(pointer).unwrap().as_str().unwrap().to_string())
            .collect()
    }

    /// `onlyUnlistened` hides finished episodes and keeps the started ones;
    /// the history of each episode comes from the listening context.
    #[tokio::test]
    async fn episode_list_filters_heard_episodes() {
        let ts = handle_test_startup().await;
        let server = &ts.test_server;
        let podcast_id = podcast("Progress");
        episode(&podcast_id, "finished", "2026-03-03T00:00:00Z");
        episode(&podcast_id, "started", "2026-03-02T00:00:00Z");
        episode(&podcast_id, "fresh", "2026-03-01T00:00:00Z");
        listen(server, "finished", 100).await;
        listen(server, "started", 40).await;

        let all = server
            .get(&format!("/api/v1/podcasts/{podcast_id}/episodes"))
            .await
            .json::<Vec<Value>>();
        assert_eq!(
            keys(&all, "/podcastEpisode/episode_id"),
            ["finished", "started", "fresh"]
        );
        assert_eq!(all[1]["podcastHistoryItem"]["position"], 40);
        assert!(all[2]["podcastHistoryItem"].is_null());

        let unheard = server
            .get(&format!(
                "/api/v1/podcasts/{podcast_id}/episodes?only_unlistened=true"
            ))
            .await
            .json::<Vec<Value>>();
        assert_eq!(
            keys(&unheard, "/podcastEpisode/episode_id"),
            ["started", "fresh"]
        );
    }

    /// The timeline restricted to favorite podcasts and to episodes without
    /// any action, with a total that matches the filters.
    #[tokio::test]
    async fn timeline_combines_favorites_and_listening_state() {
        let ts = handle_test_startup().await;
        let server = &ts.test_server;
        let (admin_id, _) = admin();
        let favored = podcast("Favored");
        let other = podcast("Other");
        crate::test_support::tests::app_state()
            .podcasts
            .update_favor_podcast(
                &crate::test_support::tests::app_state().event_bus,
                Uuid::parse_str(&favored).unwrap(),
                true,
                admin_id,
            )
            .unwrap();
        episode(&favored, "fav-new", "2026-04-03T00:00:00Z");
        episode(&favored, "fav-heard", "2026-04-02T00:00:00Z");
        episode(&other, "other-new", "2026-04-04T00:00:00Z");
        listen(server, "fav-heard", 10).await;

        let timeline = |query: &'static str| async move {
            server
                .get(&format!("/api/v1/podcasts/timeline?{query}"))
                .await
                .json::<Value>()
        };

        let everything =
            timeline("favoredOnly=false&notListened=false&favoredEpisodes=false").await;
        assert_eq!(everything["totalElements"], 3);
        let data = everything["data"].as_array().unwrap();
        assert_eq!(
            keys(data, "/podcast_episode/episode_id"),
            ["other-new", "fav-new", "fav-heard"]
        );
        assert_eq!(
            data[2]["history"]["position"], 10,
            "history of the heard episode"
        );
        assert_eq!(
            data[1]["favorite"]["favored"], true,
            "podcast favorite flag"
        );

        let favored_unheard =
            timeline("favoredOnly=true&notListened=true&favoredEpisodes=false").await;
        assert_eq!(favored_unheard["totalElements"], 1);
        assert_eq!(
            keys(
                favored_unheard["data"].as_array().unwrap(),
                "/podcast_episode/episode_id"
            ),
            ["fav-new"]
        );
    }

    /// A play that never got past position 0 (e.g. the file failed to load)
    /// does not count as heard, so the episode stays in "unplayed" lists.
    #[tokio::test]
    async fn play_at_position_zero_does_not_count_as_heard() {
        let ts = handle_test_startup().await;
        let (admin_id, admin_name) = admin();
        let podcast_id = podcast("Zero");
        episode(&podcast_id, "failed", "2026-05-02T00:00:00Z");
        episode(&podcast_id, "heard", "2026-05-01T00:00:00Z");
        listen(&ts.test_server, "failed", 0).await;
        listen(&ts.test_server, "heard", 30).await;

        let listener = Listener::new(admin_id, admin_name);
        let actions = podfetch_listening::persistence::episode::DieselEpisodeRepository::new(
            app_state().database.clone(),
        );
        assert_eq!(
            actions.guids_with_actions(&listener).unwrap(),
            ["guid-heard"]
        );
    }

    /// Records that the admin played the episode to `position` at a minute of
    /// one fixed hour.
    fn played(key: &str, minute: u32, position: i32, total: Option<i32>) {
        use podfetch_listening::domain::episode::NewEpisode;
        let (id, name) = admin();
        podfetch_listening::persistence::episode::DieselEpisodeRepository::new(
            app_state().database.clone(),
        )
        .create(NewEpisode {
            listener: Listener::new(id, name),
            device: "phone".to_string(),
            podcast: "https://example.com/feed.xml".to_string(),
            episode: format!("https://example.com/{key}.mp3"),
            timestamp: chrono::NaiveDate::from_ymd_opt(2026, 5, 1)
                .unwrap()
                .and_hms_opt(12, minute, 0)
                .unwrap(),
            guid: Some(format!("guid-{key}")),
            action: "play".to_string(),
            started: Some(0),
            position: Some(position),
            total,
        })
        .unwrap();
    }

    async fn last_watched(server: &axum_test::TestServer, query: &str) -> Vec<Value> {
        let response = server
            .get(&format!("/api/v1/podcasts/episode/lastwatched?{query}"))
            .await;
        assert_eq!(response.status_code(), 200);
        response.json::<Vec<Value>>()
    }

    #[tokio::test]
    async fn last_watched_comes_in_pages_that_lose_no_episode() {
        let server = handle_test_startup().await;
        let podcast = podcast("Last watched pages");
        // Three share a timestamp; "gone" is not in the catalog any more.
        for (key, minute) in [
            ("p1", 50),
            ("gone", 45),
            ("p2", 40),
            ("p3", 40),
            ("p4", 40),
            ("p5", 10),
        ] {
            if key != "gone" {
                episode(&podcast, key, "2026-01-01");
            }
            played(key, minute, 10, Some(60));
        }

        let first = last_watched(&server.test_server, "limit=2").await;
        let mut found = keys(&first, "/podcastEpisode/episode_id");
        assert_eq!(found[0], "p1");
        assert_eq!(found.len(), 4, "equal timestamps stay on one page");
        let cursor = first.last().unwrap()["episode"]["timestamp"]
            .as_str()
            .unwrap();
        let second = last_watched(
            &server.test_server,
            &format!("limit=2&lastTimestamp={cursor}"),
        )
        .await;
        found.extend(keys(&second, "/podcastEpisode/episode_id"));

        found.sort();
        assert_eq!(found, ["p1", "p2", "p3", "p4", "p5"]);
        assert_eq!(second.len(), 1, "a short page is the last one");
    }

    #[tokio::test]
    async fn last_watched_can_leave_out_what_is_not_in_progress() {
        let server = handle_test_startup().await;
        let podcast = podcast("Last watched progress");
        for (key, minute, position, total) in [
            ("finished", 50, 60, Some(60)),
            ("nearly", 49, 59, Some(60)),
            ("unplayed", 48, 0, Some(60)),
            ("half", 47, 30, Some(60)),
            // The client did not say how long it is; the catalog knows.
            ("no-total", 46, 30, None),
            ("no-total-finished", 45, 100, None),
        ] {
            episode(&podcast, key, "2026-01-01");
            played(key, minute, position, total);
        }

        let page = last_watched(&server.test_server, "inProgress=true&limit=1").await;
        assert_eq!(keys(&page, "/podcastEpisode/episode_id"), ["half"]);
        let all = last_watched(&server.test_server, "inProgress=true").await;
        assert_eq!(
            keys(&all, "/podcastEpisode/episode_id"),
            ["half", "no-total"]
        );
        assert_eq!(last_watched(&server.test_server, "").await.len(), 6);
    }

    /// Listening removes the actions of a deleted user when it handles
    /// `identity.user_deleted`, without relying on the foreign key cascade.
    #[tokio::test]
    async fn user_deleted_removes_episode_actions() {
        let ts = handle_test_startup().await;
        let state = app_state();
        let (admin_id, admin_name) = admin();
        let podcast_id = podcast("Cleanup");
        episode(&podcast_id, "cleanup", "2026-05-01T00:00:00Z");
        listen(&ts.test_server, "cleanup", 30).await;
        let listener = Listener::new(admin_id, admin_name.clone());
        let actions = podfetch_listening::persistence::episode::DieselEpisodeRepository::new(
            crate::test_support::tests::app_state().database.clone(),
        );
        assert_eq!(actions.guids_with_actions(&listener).unwrap().len(), 1);

        let processor = state.event_bus.spawn_processor();
        state
            .event_bus
            .publish(&UserDeleted {
                user_id: UserId::from(admin_id),
                username: admin_name,
            })
            .unwrap();
        let mut done = false;
        for _ in 0..100 {
            done = state
                .event_bus
                .deliveries(None, 100)
                .unwrap()
                .iter()
                .any(|d| d.handler == CLEANUP_ON_USER_DELETED && d.status == "done");
            if done {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        processor.stop(Duration::from_secs(1)).await;

        assert!(done, "cleanup handler ran");
        assert!(actions.guids_with_actions(&listener).unwrap().is_empty());
        assert!(
            crate::test_support::tests::app_state()
                .listening_events
                .get_by_user_and_range(admin_id, None, None)
                .unwrap()
                .is_empty()
        );
    }

    fn catalog_id(key: &str) -> Uuid {
        let episode = crate::test_support::tests::episode_by_feed_id(key);
        Uuid::parse_str(&episode.id).unwrap()
    }

    fn queue(user_id: Uuid, key: &str) {
        app_state()
            .episode_triage_service
            .set_status(user_id, catalog_id(key), TriageStatus::Queued)
            .unwrap();
    }

    async fn waiting(server: &axum_test::TestServer) -> Vec<String> {
        let items = server
            .get("/api/v1/episodes/waiting-list")
            .await
            .json::<Vec<Value>>();
        keys(&items, "/podcastEpisode/episode_id")
    }

    /// Handles every event that is stored right now.
    async fn handle_events() {
        let bus = app_state().event_bus.clone();
        let processor = bus.spawn_processor();
        for _ in 0..100 {
            if bus
                .deliveries(None, 100)
                .unwrap()
                .iter()
                .all(|delivery| delivery.status == "done")
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        processor.stop(Duration::from_secs(1)).await;
    }

    #[tokio::test]
    async fn a_finished_episode_leaves_the_waiting_list() {
        let ts = handle_test_startup().await;
        let server = &ts.test_server;
        let (admin_id, _) = admin();
        let podcast_id = podcast("Queue");
        episode(&podcast_id, "first", "2026-03-02T00:00:00Z");
        episode(&podcast_id, "second", "2026-03-01T00:00:00Z");
        queue(admin_id, "first");
        queue(admin_id, "second");

        listen(server, "first", 97).await;
        handle_events().await;
        assert_eq!(waiting(server).await, ["first", "second"]);

        listen(server, "first", 98).await;
        handle_events().await;
        assert_eq!(waiting(server).await, ["second"]);

        // Picked again on purpose: it stays until it was played once more.
        queue(admin_id, "first");
        listen(server, "first", 100).await;
        handle_events().await;
        assert_eq!(waiting(server).await, ["second", "first"]);
        listen(server, "first", 5).await;
        listen(server, "first", 99).await;
        handle_events().await;
        assert_eq!(waiting(server).await, ["second"]);
    }

    #[tokio::test]
    async fn episodes_marked_as_played_leave_the_waiting_list() {
        let ts = handle_test_startup().await;
        let server = &ts.test_server;
        let (admin_id, admin_name) = admin();
        let podcast_id = podcast("Marked");
        for key in ["one", "two", "three"] {
            episode(&podcast_id, key, "2026-03-01T00:00:00Z");
            queue(admin_id, key);
        }
        let watchtime = app_state().watchtime_service;

        watchtime
            .set_episode_played("two", &admin_name, true)
            .unwrap();
        handle_events().await;
        assert_eq!(waiting(server).await, ["one", "three"]);

        watchtime
            .set_episode_played("one", &admin_name, false)
            .unwrap();
        handle_events().await;
        assert_eq!(waiting(server).await, ["one", "three"]);

        watchtime
            .set_podcast_episodes_played(Uuid::parse_str(&podcast_id).unwrap(), &admin_name, true)
            .unwrap();
        handle_events().await;
        assert!(waiting(server).await.is_empty());
    }

    #[tokio::test]
    async fn an_episode_finished_in_a_gpodder_client_leaves_the_waiting_list() {
        let ts = handle_test_startup().await;
        let server = &ts.test_server;
        let (admin_id, admin_name) = admin();
        let podcast_id = podcast("Client");
        episode(&podcast_id, "new", "2026-03-02T00:00:00Z");
        episode(&podcast_id, "known", "2026-03-01T00:00:00Z");
        queue(admin_id, "new");
        queue(admin_id, "known");
        let upload = |key: &str, action: &str, position: i32| {
            app_state()
                .watchtime_service
                .upsert_episode_by_guid(podfetch_listening::domain::episode::Episode {
                    id: Uuid::now_v7(),
                    user_id: admin_id,
                    username: admin_name.clone(),
                    device: "phone".to_string(),
                    podcast: "https://example.com/Client.xml".to_string(),
                    episode: format!("https://example.com/{key}.mp3"),
                    timestamp: chrono::Utc::now().naive_utc(),
                    guid: Some(format!("guid-{key}")),
                    action: action.to_string(),
                    started: Some(0),
                    position: Some(position),
                    total: Some(100),
                })
                .unwrap();
        };

        upload("known", "play", 50);
        upload("new", "download", 100);
        handle_events().await;
        assert_eq!(waiting(server).await, ["new", "known"]);

        upload("known", "play", 100);
        handle_events().await;
        assert_eq!(waiting(server).await, ["new"]);
    }

    /// `(unplayed, newest episode)` of a podcast in the overview.
    async fn overview(server: &axum_test::TestServer, podcast_id: &str) -> Option<(i64, String)> {
        server
            .get("/api/v1/podcasts/overview")
            .await
            .json::<Vec<Value>>()
            .iter()
            .find(|podcast| podcast["podcastId"] == podcast_id)
            .map(|podcast| {
                (
                    podcast["unplayed"].as_i64().unwrap(),
                    podcast["newestEpisode"].as_str().unwrap().to_string(),
                )
            })
    }

    #[tokio::test]
    async fn the_overview_counts_episodes_that_were_not_played_to_the_end() {
        let ts = handle_test_startup().await;
        let server = &ts.test_server;
        let (admin_id, admin_name) = admin();
        let podcast_id = podcast("Overview");
        let other = podcast("Overview other");
        let empty = podcast("Overview empty");
        episode(&podcast_id, "o-old", "2026-03-01T00:00:00Z");
        episode(&podcast_id, "o-new", "2026-03-03T00:00:00Z");
        episode(&podcast_id, "o-mid", "2026-03-02T00:00:00Z");
        episode(&podcast_id, "o-hidden", "2026-03-04T00:00:00Z");
        diesel::update(pe::podcast_episodes)
            .filter(pe::episode_id.eq("o-hidden"))
            .set(pe::hidden_reason.eq("too_short"))
            .execute(&mut get_connection())
            .unwrap();
        episode(&other, "o-other", "2026-01-01T00:00:00Z");
        let newest = "2026-03-03T00:00:00Z".to_string();
        assert_eq!(
            overview(server, &podcast_id).await,
            Some((3, newest.clone()))
        );

        listen(server, "o-old", 97).await;
        listen(server, "o-new", 98).await;
        assert_eq!(
            overview(server, &podcast_id).await,
            Some((2, newest.clone())),
            "a started episode is still unplayed"
        );

        // Started over on another device later: unplayed again.
        let watchtime = app_state().watchtime_service;
        watchtime
            .set_episode_played("o-mid", &admin_name, true)
            .unwrap();
        assert_eq!(
            overview(server, &podcast_id).await,
            Some((1, newest.clone()))
        );
        watchtime
            .insert_episode(podfetch_listening::domain::episode::Episode {
                id: Uuid::now_v7(),
                user_id: admin_id,
                username: admin_name.clone(),
                device: "phone".to_string(),
                podcast: "https://example.com/Overview.xml".to_string(),
                episode: "https://example.com/o-mid.mp3".to_string(),
                timestamp: chrono::Utc::now().naive_utc() + chrono::Duration::seconds(5),
                guid: Some("guid-o-mid".to_string()),
                action: "play".to_string(),
                started: Some(0),
                position: Some(10),
                total: Some(100),
            })
            .unwrap();
        assert_eq!(overview(server, &podcast_id).await, Some((2, newest)));

        assert_eq!(overview(server, &other).await.unwrap().0, 1);
        assert_eq!(overview(server, &empty).await, None);
    }
}
