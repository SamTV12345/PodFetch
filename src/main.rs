use std::env;
use std::env::args;
use std::process::exit;

use crate::command_line_runner::start_command_line;

use common_infrastructure::config::EnvironmentService;
use podfetch_web::application::Application;
use std::sync::Arc;

mod agent;
mod command_line_runner;

fn main() -> std::io::Result<()> {
    #[cfg(feature = "mysql")]
    allow_mysql_without_certificate();
    run()
}

/// MariaDB's client library refuses every server without a certificate it can
/// verify: a MySQL or a MariaDB before 11.4 as it is installed. Without
/// `ssl_ca` in the URL PodFetch accepts these, as it does for Postgres; with
/// `ssl_ca` the connection is encrypted and the certificate verified.
#[cfg(feature = "mysql")]
#[allow(unsafe_code)]
fn allow_mysql_without_certificate() {
    let verify = env::var("DATABASE_URL").is_ok_and(|url| url.contains("ssl_ca="));
    if !verify {
        // The library offers this as an option too, but diesel can't set it.
        // SAFETY: called first in `main`, before any other thread exists.
        unsafe { env::set_var("MARIADB_TLS_DISABLE_PEER_VERIFICATION", "1") };
    }
}

#[tokio::main]
async fn run() -> std::io::Result<()> {
    println!(
        "Debug file located at location {}",
        concat!(env!("OUT_DIR"), "/built.rs")
    );

    EnvironmentService::print_banner();
    common_infrastructure::logging::init_logging();
    // The one place the configuration is read; everything else gets it
    // handed in.
    let environment = Arc::new(EnvironmentService::new());
    environment.get_environment();

    let raw_args: Vec<String> = args().collect();
    if raw_args.iter().any(|a| a == "--agent") {
        let mut iter = raw_args.into_iter();
        iter.next(); // skip binary path
        let agent_args: Vec<String> = iter.collect();
        let config = match agent::config::parse_from_iter(agent_args) {
            Ok(cfg) => cfg,
            Err(e) => {
                eprintln!("agent config error: {e}");
                exit(2);
            }
        };
        return agent::run_agent(config).await;
    }

    let database = match common_infrastructure::db::Database::from_url(
        &environment.database_url,
        environment.max_database_connections(),
    ) {
        Ok(database) => database,
        Err(e) => {
            eprintln!("PodFetch cannot start: could not open the database: {e}");
            exit(1);
        }
    };
    let app = match Application::build(environment, database) {
        Ok(app) => app,
        Err(e) => {
            eprintln!("PodFetch cannot start: {e}");
            exit(1);
        }
    };

    if args().len() > 1 {
        if let Err(e) = start_command_line(app.state(), args()).await {
            tracing::error!("Error in command line: {e}");
            exit(1);
        }
        exit(0)
    }

    app.run().await
}
