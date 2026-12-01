//! Test-only: every test runs on a database of its own.

use common_infrastructure::db::Database;
use std::cell::RefCell;
use std::path::PathBuf;

thread_local! {
    /// The database of the test running on this thread.
    static CURRENT: RefCell<Option<Database>> = const { RefCell::new(None) };
}

/// A migrated SQLite database of the test's own; the running test's
/// [`database`] until dropped, then removed.
pub(crate) struct TestDatabase {
    path: PathBuf,
}

/// Creates the test's database. Hold the returned value for the whole test.
pub(crate) fn setup() -> TestDatabase {
    let path = std::env::temp_dir().join(format!("pf-transcripts-{}.db", uuid::Uuid::new_v4()));
    let database = Database::from_url(&format!("sqlite://{}", path.display()), 4)
        .expect("sqlite test database");
    podfetch_persistence::migrate(&database);
    CURRENT.with(|current| *current.borrow_mut() = Some(database));
    TestDatabase { path }
}

/// The running test's database (see [`setup`]).
pub(crate) fn database() -> Database {
    CURRENT.with(|current| {
        current
            .borrow()
            .clone()
            .expect("database() needs a test database (setup)")
    })
}

impl Drop for TestDatabase {
    fn drop(&mut self) {
        CURRENT.with(|current| *current.borrow_mut() = None);
        for suffix in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{suffix}", self.path.display()));
        }
    }
}
