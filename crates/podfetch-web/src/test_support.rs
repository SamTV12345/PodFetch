/// Integration test infrastructure.
#[cfg(test)]
pub mod tests {
    use axum_test::TestServer;
    use std::sync::MutexGuard;

    pub struct TestServerWrapper<'a> {
        pub test_server: TestServer,
        pub mutex: MutexGuard<'a, ()>,
    }

    pub static GLOBAL_MUTEX: std::sync::Mutex<()> = std::sync::Mutex::new(());

    fn lock_global_mutex_recovering_poison<'a>() -> MutexGuard<'a, ()> {
        match GLOBAL_MUTEX.lock() {
            Ok(guard) => guard,
            Err(poisoned) => {
                eprintln!("GLOBAL_MUTEX is poisoned, recovering lock for continued test execution");
                poisoned.into_inner()
            }
        }
    }

    #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
    static POSTGRES_CONTAINER_INIT: tokio::sync::OnceCell<()> = tokio::sync::OnceCell::const_new();

    #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
    async fn ensure_shared_postgres_container() {
        use testcontainers::runners::AsyncRunner;
        use testcontainers::{ContainerRequest, ImageExt};
        use testcontainers_modules::postgres::Postgres;

        fn setup_container() -> ContainerRequest<Postgres> {
            Postgres::default()
                .with_tag("18-alpine")
                .with_mapped_port(55002, 5432.into())
        }

        // A container another test binary left behind can still hold the
        // port while it is being torn down: then nothing answers, yet the
        // port can't be bound. Starting is retried until a server answers
        // or the start works.
        POSTGRES_CONTAINER_INIT
            .get_or_init(|| async {
                let mut last_error = String::new();
                for _ in 0..60 {
                    if tokio::net::TcpStream::connect("127.0.0.1:55002")
                        .await
                        .is_ok()
                    {
                        return;
                    }
                    match AsyncRunner::start(setup_container()).await {
                        Ok(container) => {
                            std::mem::forget(container);
                            return;
                        }
                        Err(error) => {
                            last_error = error.to_string();
                            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
                        }
                    }
                }
                panic!("Could not start shared postgres test container: {last_error}");
            })
            .await;
    }

    #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
    fn truncate_postgres_tables() {
        use diesel::{RunQueryDsl, sql_query};
        use podfetch_persistence::db::get_connection;

        sql_query(
            r#"
DO $$
DECLARE
    truncate_stmt text;
BEGIN
    SELECT
        'TRUNCATE TABLE '
        || string_agg(format('%I.%I', schemaname, tablename), ', ')
        || ' RESTART IDENTITY CASCADE'
    INTO truncate_stmt
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> '__diesel_schema_migrations';

    IF truncate_stmt IS NOT NULL THEN
        EXECUTE truncate_stmt;
    END IF;
END $$;
"#,
        )
        .execute(&mut get_connection())
        .expect("Could not truncate postgres tables for test setup");
    }

    #[cfg(feature = "sqlite")]
    fn cleanup_sqlite() {
        use diesel::RunQueryDsl;
        use podfetch_persistence::db::get_connection;

        // Order matters: delete children before parents (foreign keys)
        let tables: &[&str] = &[
            "event_deliveries",
            "events",
            "audiobookshelf_book_chapters",
            "audiobookshelf_book_audio_files",
            "audiobookshelf_book_series",
            "audiobookshelf_series",
            "audiobookshelf_book_narrators",
            "audiobookshelf_narrators",
            "audiobookshelf_book_authors",
            "audiobookshelf_authors",
            "audiobookshelf_books",
            "audiobookshelf_listening_sessions",
            "audiobookshelf_media_progress",
            "audiobookshelf_playback_sessions",
            "audiobookshelf_libraries",
            "listening_events",
            "playlist_items",
            "favorite_podcast_episodes",
            "subscriptions",
            "episodes",
            "episode_sponsor_segments",
            "podcast_episodes",
            "podcast_episode_chapters",
            "sponsorblock_user_settings",
            "tags_podcasts",
            "tags",
            "invites",
            "sessions",
            "settings",
            "podcast_settings",
            "podcasts",
            "notifications",
            "devices",
            "users",
        ];

        let mut conn = get_connection();
        for table in tables {
            let _ = diesel::sql_query(format!("DELETE FROM {table}")).execute(&mut conn);
        }
    }

    /// Set environment variables so that `EnvironmentService::new()` produces
    /// a test-friendly configuration.  `common-infrastructure` is compiled
    /// **without** `cfg(test)` when used as a dependency, so its
    /// `ENVIRONMENT_SERVICE` calls `new()` instead of `for_tests()`.
    /// We bridge that gap by injecting the right env vars before the
    /// `LazyLock` is first accessed.
    ///
    /// Call this before any access to `ENVIRONMENT_SERVICE` — including in
    /// tests that do NOT use `handle_test_startup`.
    pub fn ensure_test_env_vars() {
        use std::sync::Once;
        static INIT: Once = Once::new();
        // SAFETY: This runs exactly once (via `Once`) before any other test
        // code accesses the environment, and tests are serialised by
        // GLOBAL_MUTEX, so there are no concurrent readers.
        INIT.call_once(|| unsafe {
            // Enable GPodder routes in tests
            std::env::set_var("GPODDER_INTEGRATION_ENABLED", "true");
            std::env::set_var("AUDIOBOOKSHELF_INTEGRATION_ENABLED", "true");
            // Enable basic auth so GPodder tests can authenticate
            std::env::set_var("BASIC_AUTH", "true");
            std::env::set_var("USERNAME", "postgres");
            // EnvironmentService::new() applies sha256::digest to the raw
            // value, so we pass the plaintext here.
            std::env::set_var("PASSWORD", "postgres");
            std::env::set_var("API_KEY", "test-api-key");
            #[cfg(feature = "sqlite")]
            std::env::set_var("DATABASE_URL", "sqlite://./podcast.db");
            #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
            std::env::set_var(
                "DATABASE_URL",
                "postgres://postgres:postgres@127.0.0.1:55002/postgres",
            );
        });
    }

    /// An `AppState` on the shared test database, for tests that call
    /// services directly. Call it after `handle_test_startup`.
    pub fn app_state() -> crate::app_state::AppState {
        crate::app_state::AppState::build(
            podfetch_persistence::db::database(),
            std::sync::Arc::new(common_infrastructure::runtime::ENVIRONMENT_SERVICE.clone()),
        )
    }

    /// Loads an episode with its file state by its feed episode id.
    pub fn episode_by_feed_id(
        feed_episode_id: &str,
    ) -> podfetch_catalog::persistence::podcast_episode::PodcastEpisodeEntity {
        use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
        podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository::new(
            podfetch_persistence::db::database(),
        )
        .find_by_episode_id(feed_episode_id)
        .unwrap()
        .expect("seeded episode exists")
        .into()
    }

    /// Loads an episode with its file state by its database id.
    pub fn episode_by_id(
        id: &str,
    ) -> podfetch_catalog::persistence::podcast_episode::PodcastEpisodeEntity {
        use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
        podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository::new(
            podfetch_persistence::db::database(),
        )
        .find_by_id(uuid::Uuid::parse_str(id).unwrap())
        .unwrap()
        .expect("seeded episode exists")
        .into()
    }

    /// Changes the file state of a seeded episode (owned by the media
    /// library) and returns the episode as stored.
    pub fn change_episode_files(
        episode: &podfetch_catalog::persistence::podcast_episode::PodcastEpisodeEntity,
        change: impl FnOnce(&mut podfetch_catalog::persistence::podcast_episode::PodcastEpisodeEntity),
    ) -> podfetch_catalog::persistence::podcast_episode::PodcastEpisodeEntity {
        use podfetch_media::files::{EpisodeFile, EpisodeFileRepository};
        let mut changed = episode_by_id(&episode.id);
        change(&mut changed);
        let file = EpisodeFile {
            episode_id: changed.id.clone(),
            download_time: changed.download_time,
            file_episode_path: changed.file_episode_path.clone(),
            file_image_path: changed.file_image_path.clone(),
            download_location: changed.download_location.clone(),
            deleted: changed.deleted,
        };
        podfetch_media::persistence::DieselEpisodeFileRepository::new(
            podfetch_persistence::db::database(),
        )
        .modify(&episode.id, &mut |stored| *stored = file.clone())
        .unwrap();
        episode_by_id(&episode.id)
    }

    /// Runs the event processor until no delivery is pending any more, so a
    /// test can check what the handlers did. Failed deliveries wait for
    /// their retry and are not waited for.
    pub async fn process_events() {
        use podfetch_events::DeliveryStatus;

        let state = app_state();
        let processor = state.event_bus.spawn_processor();
        for _ in 0..200 {
            let open = [DeliveryStatus::Pending, DeliveryStatus::Processing]
                .into_iter()
                .map(|status| {
                    state
                        .event_bus
                        .deliveries(Some(status), 1000)
                        .unwrap()
                        .len()
                })
                .sum::<usize>();
            if open == 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        }
        processor.stop(std::time::Duration::from_secs(1)).await;
    }

    pub async fn handle_test_startup<'a>() -> TestServerWrapper<'a> {
        ensure_test_env_vars();
        let mutex = lock_global_mutex_recovering_poison();

        #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
        {
            ensure_shared_postgres_container().await;
            truncate_postgres_tables();
        }

        // Clean DB BEFORE building the router so insert_default_settings
        // starts with a fresh database every time.
        #[cfg(feature = "sqlite")]
        cleanup_sqlite();

        let application = crate::application::Application::build(std::sync::Arc::new(
            common_infrastructure::runtime::ENVIRONMENT_SERVICE.clone(),
        ))
        .expect("test application starts");
        let mut test_server = TestServer::new(application.router());
        test_server.add_header("Authorization", "Basic cG9zdGdyZXM6cG9zdGdyZXM=");
        TestServerWrapper { test_server, mutex }
    }

    #[cfg(feature = "sqlite")]
    impl Drop for TestServerWrapper<'_> {
        fn drop(&mut self) {
            use diesel::RunQueryDsl;
            use podfetch_persistence::db::get_connection;
            for table in [
                "event_deliveries",
                "events",
                "audiobookshelf_book_chapters",
                "audiobookshelf_book_audio_files",
                "audiobookshelf_book_series",
                "audiobookshelf_series",
                "audiobookshelf_book_narrators",
                "audiobookshelf_narrators",
                "audiobookshelf_book_authors",
                "audiobookshelf_authors",
                "audiobookshelf_books",
                "audiobookshelf_listening_sessions",
                "audiobookshelf_media_progress",
                "audiobookshelf_playback_sessions",
                "audiobookshelf_libraries",
            ] {
                let _ = diesel::sql_query(format!("DELETE FROM {table}"))
                    .execute(&mut get_connection());
            }
            {
                use podfetch_persistence::schema::listening_events::dsl::listening_events;
                diesel::delete(listening_events)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::playlist_items::dsl::playlist_items;
                diesel::delete(playlist_items)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::favorite_podcast_episodes::dsl::favorite_podcast_episodes;
                diesel::delete(favorite_podcast_episodes)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::subscriptions::dsl::subscriptions;
                diesel::delete(subscriptions)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::episodes::dsl::episodes;
                diesel::delete(episodes)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::episode_sponsor_segments::dsl::episode_sponsor_segments;
                diesel::delete(episode_sponsor_segments)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::podcast_episodes::dsl::podcast_episodes;
                diesel::delete(podcast_episodes)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::sponsorblock_user_settings::dsl::sponsorblock_user_settings;
                diesel::delete(sponsorblock_user_settings)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::tags_podcasts::dsl::tags_podcasts;
                diesel::delete(tags_podcasts)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::tags::dsl::tags;
                diesel::delete(tags).execute(&mut get_connection()).unwrap();
            }
            {
                use podfetch_persistence::schema::invites::dsl::invites;
                diesel::delete(invites)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::settings::dsl::settings;
                diesel::delete(settings)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::podcast_settings::dsl::podcast_settings;
                diesel::delete(podcast_settings)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::podcasts::dsl::podcasts;
                diesel::delete(podcasts)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::notifications::dsl::notifications;
                diesel::delete(notifications)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::devices::dsl::devices;
                diesel::delete(devices)
                    .execute(&mut get_connection())
                    .unwrap();
            }
            {
                use podfetch_persistence::schema::users::dsl::users;
                diesel::delete(users)
                    .execute(&mut get_connection())
                    .unwrap();
            }
        }
    }
}
