pub use common_infrastructure::db::*;
use common_infrastructure::runtime::ENVIRONMENT_SERVICE;
use diesel_migrations::{EmbeddedMigrations, MigrationHarness, embed_migrations};
use std::ops::DerefMut;

#[cfg(feature = "sqlite")]
pub const SQLITE_MIGRATIONS: EmbeddedMigrations = embed_migrations!("../../migrations/sqlite");

#[cfg(feature = "postgresql")]
pub const POSTGRES_MIGRATIONS: EmbeddedMigrations = embed_migrations!("../../migrations/postgres");

pub fn database() -> Database {
    shared_database(&ENVIRONMENT_SERVICE)
        .unwrap_or_else(|e| panic!("Failed to connect to database: {e}"))
}

pub fn get_connection() -> r2d2::PooledConnection<diesel::r2d2::ConnectionManager<DBType>> {
    shared_connection(&ENVIRONMENT_SERVICE)
        .unwrap_or_else(|e| panic!("Failed to connect to database: {e}"))
}

pub fn run_migrations() {
    migrate(&database());
}

/// Runs all pending migrations on `database`.
///
/// # Panics
/// When a migration fails: PodFetch cannot run on a half-migrated schema.
pub fn migrate(database: &Database) {
    let mut conn = database
        .connection()
        .unwrap_or_else(|e| panic!("Failed to connect to database: {e}"));
    match conn.deref_mut() {
        #[cfg(feature = "postgresql")]
        DBType::Postgresql(conn) => {
            conn.run_pending_migrations(POSTGRES_MIGRATIONS)
                .expect("Could not run postgres migrations");
        }
        #[cfg(feature = "sqlite")]
        DBType::Sqlite(conn) => {
            conn.run_pending_migrations(SQLITE_MIGRATIONS)
                .expect("Could not run sqlite migrations");
        }
    }
}

/// Test-only helpers shared by every DB-touching test module in this crate.
#[cfg(all(test, feature = "sqlite"))]
pub(crate) mod test_db {
    use common_infrastructure::db::Database;

    /// A migrated SQLite database of the test's own, removed when dropped.
    pub(crate) struct TestDatabase {
        pub(crate) database: Database,
        path: std::path::PathBuf,
    }

    impl Drop for TestDatabase {
        fn drop(&mut self) {
            for suffix in ["", "-wal", "-shm"] {
                let _ = std::fs::remove_file(format!("{}{suffix}", self.path.display()));
            }
        }
    }

    pub(crate) fn setup() -> TestDatabase {
        let path = std::env::temp_dir().join(format!("pf-persistence-{}.db", uuid::Uuid::new_v4()));
        let database = Database::from_url(&format!("sqlite://{}", path.display()), 2)
            .expect("sqlite test database");
        super::migrate(&database);
        TestDatabase { database, path }
    }
}
