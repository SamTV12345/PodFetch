//! How many SQL queries the listings cost.
//!
//! Since the bounded contexts compose their data through APIs instead of
//! joins, a listing runs several queries. That is fine as long as the number
//! does not grow with the number of rows (no N+1): every listing must cost
//! the same with 3 and with 30 podcasts/episodes.

use crate::test_support::tests::{
    TestServerWrapper, app_state, handle_test_startup, test_connection,
};
use diesel::connection::{Instrumentation, InstrumentationEvent, set_default_instrumentation};
use diesel::{ExpressionMethods, RunQueryDsl};
use std::collections::HashMap;
use std::sync::{Mutex, Once};

/// Queries run per connection URL (each test database has its own URL).
static QUERIES: Mutex<Option<HashMap<String, usize>>> = Mutex::new(None);

/// Counts the queries of one connection under the URL it connected to.
struct QueryCounter {
    url: Option<String>,
}

impl Instrumentation for QueryCounter {
    fn on_connection_event(&mut self, event: InstrumentationEvent<'_>) {
        match event {
            InstrumentationEvent::StartEstablishConnection { url, .. } => {
                self.url = Some(url.to_string());
            }
            InstrumentationEvent::StartQuery { .. } => {
                if let Some(url) = &self.url {
                    *QUERIES
                        .lock()
                        .unwrap()
                        .get_or_insert_with(HashMap::new)
                        .entry(url.clone())
                        .or_default() += 1;
                }
            }
            _ => {}
        }
    }
}

/// Counts every connection established from now on. Call it before the
/// test application (and with it its connection pool) is created.
fn count_queries() {
    static INSTALL: Once = Once::new();
    INSTALL.call_once(|| {
        set_default_instrumentation(|| Some(Box::new(QueryCounter { url: None })))
            .expect("query counter installs");
    });
}

/// The queries run so far on the test's database.
fn queries_so_far(server: &TestServerWrapper) -> usize {
    QUERIES.lock().unwrap().as_ref().map_or(0, |queries| {
        queries
            .iter()
            .filter(|(url, _)| url.contains(server.database_id()))
            .map(|(_, count)| count)
            .sum()
    })
}

/// The queries the GET request costs.
async fn queries_for(server: &TestServerWrapper, path: &str) -> usize {
    let before = queries_so_far(server);
    let response = server.test_server.get(path).await;
    assert_eq!(response.status_code(), 200, "GET {path}");
    queries_so_far(server) - before
}

fn insert_episode(podcast_id: &str, n: usize) {
    use podfetch_persistence::schema::podcast_episodes::dsl as pe;
    diesel::insert_into(pe::podcast_episodes)
        .values((
            pe::id.eq(podfetch_domain::ids::new_id().to_string()),
            pe::podcast_id.eq(podcast_id.to_string()),
            pe::episode_id.eq(format!("{podcast_id}-episode-{n}")),
            pe::name.eq(format!("Episode {n}")),
            pe::url.eq(format!("https://example.com/{podcast_id}/{n}.mp3")),
            pe::date_of_recording.eq(format!("2026-03-{:02}T00:00:00Z", n % 28 + 1)),
            pe::image_url.eq("http://localhost:8080/ui/default.jpg".to_string()),
            pe::total_time.eq(1800),
            pe::description.eq("query count test".to_string()),
            pe::guid.eq(format!("{podcast_id}-guid-{n}")),
            pe::episode_numbering_processed.eq(false),
        ))
        .execute(&mut test_connection())
        .unwrap();
}

/// The queries of the listings with `rows` podcasts, the first of which
/// has `rows` episodes: (podcasts, episodes of a podcast, timeline).
async fn listing_queries(rows: usize) -> (usize, usize, usize) {
    count_queries();
    let server = handle_test_startup().await;
    let mut first = None;
    for p in 0..rows {
        let podcast = app_state()
            .podcasts
            .add_podcast_to_database(
                &format!("Query Count Podcast {p}"),
                &format!("query-count-{p}"),
                &format!("https://example.com/query-count-{p}.xml"),
                "http://localhost:8080/ui/default.jpg",
                &format!("query-count-{p}"),
            )
            .unwrap();
        first.get_or_insert(podcast.id.clone());
        insert_episode(&podcast.id, 0);
    }
    let first = first.expect("at least one podcast");
    for n in 1..rows {
        insert_episode(&first, n);
    }

    // The very first request creates the configured user.
    queries_for(&server, "/api/v1/podcasts").await;
    (
        queries_for(&server, "/api/v1/podcasts").await,
        queries_for(&server, &format!("/api/v1/podcasts/{first}/episodes")).await,
        queries_for(
            &server,
            "/api/v1/podcasts/timeline?favoredOnly=false&notListened=false&favoredEpisodes=false",
        )
        .await,
    )
}

#[tokio::test]
async fn listings_do_not_run_more_queries_for_more_rows() {
    let (podcasts_few, episodes_few, timeline_few) = listing_queries(3).await;
    let (podcasts_many, episodes_many, timeline_many) = listing_queries(30).await;

    assert_eq!(
        podcasts_few, podcasts_many,
        "podcast list: {podcasts_few} queries for 3 podcasts, {podcasts_many} for 30"
    );
    assert_eq!(
        episodes_few, episodes_many,
        "episode list: {episodes_few} queries for 3 episodes, {episodes_many} for 30"
    );
    assert_eq!(
        timeline_few, timeline_many,
        "timeline: {timeline_few} queries for 3 episodes, {timeline_many} for 30"
    );

    // The counts measured when this test was written (incl. the
    // authentication lookups). Raising a budget needs a reason.
    assert!(
        podcasts_few <= 10,
        "podcast list: {podcasts_few} queries, budget 10"
    );
    assert!(
        episodes_few <= 10,
        "episode list: {episodes_few} queries, budget 10"
    );
    assert!(
        timeline_few <= 18,
        "timeline: {timeline_few} queries, budget 18"
    );
}

/// What `write_returning!` is for: MySQL has no `RETURNING` and pays for it
/// with a second query, the others don't.
#[tokio::test]
async fn only_mysql_needs_a_second_query_for_the_row_it_wrote() {
    count_queries();
    let server = handle_test_startup().await;
    let mysql = match &*test_connection() {
        #[cfg(feature = "mysql")]
        common_infrastructure::db::DBType::Mysql(_) => true,
        #[cfg(any(feature = "sqlite", feature = "postgresql"))]
        _ => false,
    };

    let before = queries_so_far(&server);
    let invite = app_state()
        .invite_service
        .create_invite("user".to_string(), true)
        .unwrap();
    let queries = queries_so_far(&server) - before;

    assert!(invite.explicit_consent);
    // One of them is the pool checking the connection.
    assert_eq!(queries, if mysql { 3 } else { 2 });
}
