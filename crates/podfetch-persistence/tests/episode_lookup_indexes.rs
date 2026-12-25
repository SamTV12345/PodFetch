//! A feed refresh looks up every item by its guid. Without an index each
//! lookup reads the whole `podcast_episodes` table, so a refresh of all feeds
//! takes hours once the catalog holds tens of thousands of episodes.
#![cfg(feature = "sqlite")]

use diesel::connection::SimpleConnection;
use diesel::sql_types::Text;
use diesel::sqlite::SqliteConnection;
use diesel::{Connection, QueryableByName, RunQueryDsl, sql_query};
use diesel_migrations::MigrationHarness;
use podfetch_persistence::db::SQLITE_MIGRATIONS;

#[derive(QueryableByName)]
struct PlanRow {
    #[diesel(sql_type = Text)]
    detail: String,
}

fn plan(conn: &mut SqliteConnection, column: &str) -> String {
    sql_query(format!(
        "EXPLAIN QUERY PLAN SELECT * FROM podcast_episodes WHERE {column} = 'x'"
    ))
    .load::<PlanRow>(conn)
    .expect("query plan")
    .into_iter()
    .map(|row| row.detail)
    .collect::<Vec<_>>()
    .join("; ")
}

#[test]
fn episode_lookups_use_an_index() {
    let mut conn = SqliteConnection::establish(":memory:").expect("establish");
    conn.batch_execute("PRAGMA foreign_keys = ON;").unwrap();
    conn.run_pending_migrations(SQLITE_MIGRATIONS)
        .expect("migrations apply");

    for column in ["guid", "episode_id"] {
        let plan = plan(&mut conn, column);
        assert!(
            plan.contains("USING INDEX"),
            "lookup by {column} reads the whole table: {plan}"
        );
    }
}
