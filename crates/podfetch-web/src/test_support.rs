/// Integration test infrastructure.
#[cfg(test)]
pub mod tests {
    use axum_test::TestServer;

    pub struct TestServerWrapper {
        pub test_server: TestServer,
        /// The application state of this test, on its own database.
        pub state: crate::app_state::AppState,
        _database: TestDatabase,
        _files: TestFolder,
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
                .with_cmd(["-c", "max_connections=1000"])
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

    #[cfg(all(
        feature = "mysql",
        not(any(feature = "sqlite", feature = "postgresql"))
    ))]
    async fn ensure_shared_mysql_container() {
        use testcontainers::ImageExt;
        use testcontainers::runners::AsyncRunner;
        use testcontainers_modules::mysql::Mysql;
        static STARTED: tokio::sync::OnceCell<()> = tokio::sync::OnceCell::const_new();

        // Uses what listens on the port, a MySQL or a MariaDB whose `root`
        // has no password, otherwise starts a MySQL. Retried for the same
        // reason as for Postgres above.
        STARTED
            .get_or_init(|| async {
                let mut last_error = String::new();
                for _ in 0..60 {
                    if tokio::net::TcpStream::connect("127.0.0.1:55003")
                        .await
                        .is_ok()
                    {
                        return;
                    }
                    let start = Mysql::default()
                        .with_tag("8.4")
                        .with_cmd(["--max-connections=1000"])
                        .with_mapped_port(55003, 3306.into())
                        .start();
                    match start.await {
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
                panic!("Could not start shared mysql test container: {last_error}");
            })
            .await;
    }

    /// A database of its own for one test: a temporary SQLite file, or a
    /// database of its own in the shared Postgres or MySQL container. Migrated on
    /// creation, removed when dropped.
    pub struct TestDatabase {
        /// Unique per test; part of the database's file name or name.
        id: String,
        database: common_infrastructure::db::Database,
        #[cfg(feature = "sqlite")]
        path: std::path::PathBuf,
        #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
        name: String,
        #[cfg(all(
            feature = "mysql",
            not(any(feature = "sqlite", feature = "postgresql"))
        ))]
        name: String,
    }

    impl TestDatabase {
        #[cfg(feature = "sqlite")]
        pub async fn create() -> Self {
            let id = uuid::Uuid::new_v4().simple().to_string();
            let path = std::env::temp_dir().join(format!("podfetch-test-{id}.db"));
            let database = common_infrastructure::db::Database::from_url(
                &format!("sqlite://{}", path.display()),
                4,
            )
            .expect("test database opens");
            podfetch_persistence::migrate(&database);
            Self { id, database, path }
        }

        #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
        pub async fn create() -> Self {
            use diesel::{Connection, RunQueryDsl};
            ensure_shared_postgres_container().await;
            let id = uuid::Uuid::new_v4().simple().to_string();
            let name = format!("test_{id}");
            let mut admin = diesel::PgConnection::establish(POSTGRES_ADMIN_URL)
                .expect("connects to the test postgres");
            diesel::sql_query(format!("CREATE DATABASE {name}"))
                .execute(&mut admin)
                .expect("creates the test database");
            let database = common_infrastructure::db::Database::from_url(
                &format!("postgres://postgres:postgres@127.0.0.1:55002/{name}"),
                4,
            )
            .expect("test database opens");
            podfetch_persistence::migrate(&database);
            Self { id, database, name }
        }

        #[cfg(all(
            feature = "mysql",
            not(any(feature = "sqlite", feature = "postgresql"))
        ))]
        pub async fn create() -> Self {
            use diesel::{Connection, RunQueryDsl};
            ensure_shared_mysql_container().await;
            let id = uuid::Uuid::new_v4().simple().to_string();
            let name = format!("test_{id}");
            let mut admin = diesel::MysqlConnection::establish(MYSQL_ADMIN_URL)
                .expect("connects to the test mysql");
            diesel::sql_query(format!("CREATE DATABASE {name}"))
                .execute(&mut admin)
                .expect("creates the test database");
            let database = common_infrastructure::db::Database::from_url(
                &format!("mysql://root@127.0.0.1:55003/{name}"),
                4,
            )
            .expect("test database opens");
            podfetch_persistence::migrate(&database);
            Self { id, database, name }
        }

        /// Unique per test; appears in the database's connection URL.
        pub fn id(&self) -> &str {
            &self.id
        }

        pub fn database(&self) -> common_infrastructure::db::Database {
            self.database.clone()
        }
    }

    #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
    const POSTGRES_ADMIN_URL: &str = "postgres://postgres:postgres@127.0.0.1:55002/postgres";

    #[cfg(all(
        feature = "mysql",
        not(any(feature = "sqlite", feature = "postgresql"))
    ))]
    #[derive(diesel::QueryableByName)]
    struct OpenConnection {
        #[diesel(sql_type = diesel::sql_types::BigInt)]
        id: i64,
    }

    #[cfg(all(
        feature = "mysql",
        not(any(feature = "sqlite", feature = "postgresql"))
    ))]
    const MYSQL_ADMIN_URL: &str = "mysql://root@127.0.0.1:55003/mysql";

    impl Drop for TestDatabase {
        #[cfg(feature = "sqlite")]
        fn drop(&mut self) {
            for suffix in ["", "-wal", "-shm"] {
                let _ = std::fs::remove_file(format!("{}{suffix}", self.path.display()));
            }
        }

        #[cfg(all(feature = "postgresql", not(feature = "sqlite")))]
        fn drop(&mut self) {
            use diesel::{Connection, RunQueryDsl};
            if let Ok(mut admin) = diesel::PgConnection::establish(POSTGRES_ADMIN_URL) {
                let _ = diesel::sql_query(format!(
                    "DROP DATABASE IF EXISTS {} WITH (FORCE)",
                    self.name
                ))
                .execute(&mut admin);
            }
        }

        #[cfg(all(
            feature = "mysql",
            not(any(feature = "sqlite", feature = "postgresql"))
        ))]
        fn drop(&mut self) {
            use diesel::{Connection, RunQueryDsl};
            if let Ok(mut admin) = diesel::MysqlConnection::establish(MYSQL_ADMIN_URL) {
                // Background work of the test may still hold connections;
                // Postgres closes them with FORCE.
                let open: Vec<OpenConnection> = diesel::sql_query(format!(
                    "SELECT CAST(id AS SIGNED) AS id FROM information_schema.processlist \
                     WHERE db = '{}'",
                    self.name
                ))
                .load(&mut admin)
                .unwrap_or_default();
                for connection in open {
                    let _ =
                        diesel::sql_query(format!("KILL {}", connection.id)).execute(&mut admin);
                }
                let _ = diesel::sql_query(format!("DROP DATABASE IF EXISTS {}", self.name))
                    .execute(&mut admin);
            }
        }
    }

    /// The configuration the tests start from (read once, after the test env
    /// vars are set). Test-only: application code gets its environment
    /// passed.
    pub static ENVIRONMENT_SERVICE: std::sync::LazyLock<
        common_infrastructure::config::EnvironmentService,
    > = std::sync::LazyLock::new(|| {
        ensure_test_env_vars();
        common_infrastructure::config::EnvironmentService::new()
    });

    thread_local! {
        /// The state of the test running on this thread.
        static CURRENT: std::cell::RefCell<Option<crate::app_state::AppState>> =
            const { std::cell::RefCell::new(None) };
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
    #[allow(unsafe_code)]
    pub fn ensure_test_env_vars() {
        use std::sync::Once;
        static INIT: Once = Once::new();
        // SAFETY: This runs exactly once (via `Once`) before any other test
        // code accesses the environment; `Once` makes every other caller wait
        // until it is done.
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
            #[cfg(all(
                feature = "mysql",
                not(any(feature = "sqlite", feature = "postgresql"))
            ))]
            std::env::set_var("DATABASE_URL", MYSQL_ADMIN_URL);
        });
    }

    /// The `AppState` of the running test (on its own database), for tests
    /// that call services directly. Call it after `handle_test_startup`.
    pub fn app_state() -> crate::app_state::AppState {
        CURRENT.with(|current| {
            current
                .borrow()
                .clone()
                .expect("app_state() needs a running test application (handle_test_startup)")
        })
    }

    /// The running test's database.
    pub fn test_database() -> common_infrastructure::db::Database {
        app_state().database
    }

    /// A connection to the running test's database.
    pub fn test_connection()
    -> r2d2::PooledConnection<diesel::r2d2::ConnectionManager<common_infrastructure::db::DBType>>
    {
        test_database()
            .connection()
            .expect("test database connection")
    }

    /// Loads an episode with its file state by its feed episode id.
    pub fn episode_by_feed_id(feed_episode_id: &str) -> crate::episodes::PodcastEpisodeEntity {
        use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
        podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository::new(
            test_database(),
        )
        .find_by_episode_id(feed_episode_id)
        .unwrap()
        .map(|episode| app_state().episodes.with_file(episode))
        .expect("seeded episode exists")
        .unwrap()
    }

    /// Loads an episode with its file state by its database id.
    pub fn episode_by_id(id: &str) -> crate::episodes::PodcastEpisodeEntity {
        use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
        podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository::new(
            test_database(),
        )
        .find_by_id(uuid::Uuid::parse_str(id).unwrap())
        .unwrap()
        .map(|episode| app_state().episodes.with_file(episode))
        .expect("seeded episode exists")
        .unwrap()
    }

    /// Changes the file state of a seeded episode (owned by the media
    /// library) and returns the episode as stored.
    pub fn change_episode_files(
        episode: &crate::episodes::PodcastEpisodeEntity,
        change: impl FnOnce(&mut crate::episodes::PodcastEpisodeEntity),
    ) -> crate::episodes::PodcastEpisodeEntity {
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
        podfetch_media::persistence::DieselEpisodeFileRepository::new(test_database())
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

    pub async fn handle_test_startup() -> TestServerWrapper {
        ensure_test_env_vars();
        // Everything the test writes is its own: a database and a podcast
        // folder of its own, so tests run in parallel.
        let test_database = TestDatabase::create().await;
        let files = TestFolder::create();
        let mut environment = ENVIRONMENT_SERVICE.clone();
        environment.default_podfetch_folder = files.path.display().to_string();
        let application = crate::application::Application::build(
            std::sync::Arc::new(environment),
            test_database.database(),
        )
        .expect("test application starts");
        let state = application.state().clone();
        CURRENT.with(|current| *current.borrow_mut() = Some(state.clone()));
        let mut test_server = TestServer::new(application.router());
        test_server.add_header("Authorization", "Basic cG9zdGdyZXM6cG9zdGdyZXM=");
        TestServerWrapper {
            test_server,
            state,
            _database: test_database,
            _files: files,
        }
    }

    /// A temporary podcast folder of the test's own, removed when dropped.
    pub struct TestFolder {
        pub path: std::path::PathBuf,
    }

    impl TestFolder {
        fn create() -> Self {
            let path =
                std::env::temp_dir().join(format!("podfetch-test-files-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&path).expect("test podcast folder");
            Self { path }
        }
    }

    impl Drop for TestFolder {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.path);
        }
    }

    impl TestServerWrapper {
        /// Unique per test; appears in the test database's connection URL.
        pub fn database_id(&self) -> &str {
            self._database.id()
        }
    }

    impl Drop for TestServerWrapper {
        fn drop(&mut self) {
            CURRENT.with(|current| *current.borrow_mut() = None);
        }
    }
}
