//! Every schema change exists for each database.
#![allow(clippy::unwrap_used)] // integration test: a panic here fails the test, not a request

use std::collections::BTreeSet;
use std::path::Path;

/// What MySQL starts from; the older migrations are part of it.
const MYSQL_BASELINE: &str = "2026-12-30-120000_baseline";

fn migrations_after_the_baseline(database: &str) -> BTreeSet<String> {
    let directory = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../migrations")
        .join(database);
    std::fs::read_dir(directory)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| name.as_str() > MYSQL_BASELINE)
        .collect()
}

#[test]
fn a_migration_after_the_mysql_baseline_exists_for_all_databases() {
    let sqlite = migrations_after_the_baseline("sqlite");
    assert_eq!(sqlite, migrations_after_the_baseline("postgres"));
    assert_eq!(sqlite, migrations_after_the_baseline("mysql"));
}
