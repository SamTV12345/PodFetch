//! The transcripts context's worker (`podfetch_transcripts::worker`), wired
//! for the web layer: configured from the environment, the UI hears about
//! the jobs' status.

use crate::server::ChatServerHandle;
use podfetch_transcripts::persistence::TranscriptionJobRepositoryImpl;
use podfetch_transcripts::worker::{JobListener, run_worker};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

/// Shows the jobs' status in the UI.
struct UiJobListener(ChatServerHandle);

impl JobListener for UiJobListener {
    fn status_changed(&self, episode_id: &str, status: &str, error: Option<&str>) {
        self.0
            .broadcast_transcription_status(episode_id, status, error);
    }
}

/// Runs the transcription worker while a Whisper backend is configured.
pub async fn run_transcription_worker(
    ui: ChatServerHandle,
    sources: crate::media::TranscriptSources,
    database: common_infrastructure::db::Database,
    transcripts: Arc<crate::services::transcript::service::TranscriptService>,
    environment: Arc<common_infrastructure::config::EnvironmentService>,
) {
    let Some(config) = environment.transcription_config.clone() else {
        tracing::info!("Transcription worker not starting: no transcription backend configured");
        return;
    };
    run_worker(
        config,
        Arc::new(TranscriptionJobRepositoryImpl::new(database)),
        transcripts,
        Arc::new(sources),
        Arc::new(UiJobListener(ui)),
        Arc::new(AtomicBool::new(false)),
    )
    .await;
}
