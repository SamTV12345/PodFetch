//! The transcripts context's worker (`podfetch_transcripts::worker`), wired
//! for the web layer: configured from the environment, the UI hears about
//! the jobs' status.

use crate::server::ChatServerHandle;
use common_infrastructure::runtime::ENVIRONMENT_SERVICE;
use podfetch_persistence::db::database;
use podfetch_transcripts::persistence::TranscriptionJobRepositoryImpl;
use podfetch_transcripts::worker::{JobListener, run_worker};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

/// Shows the jobs' status in the UI.
struct UiJobListener;

impl JobListener for UiJobListener {
    fn status_changed(&self, episode_id: &str, status: &str, error: Option<&str>) {
        ChatServerHandle::broadcast_transcription_status(episode_id, status, error);
    }
}

/// Runs the transcription worker while a Whisper backend is configured.
pub async fn run_transcription_worker() {
    let Some(config) = ENVIRONMENT_SERVICE.transcription_config.clone() else {
        tracing::info!("Transcription worker not starting: no transcription backend configured");
        return;
    };
    run_worker(
        config,
        Arc::new(TranscriptionJobRepositoryImpl::new(database())),
        Arc::new(crate::services::transcript::service::default_service()),
        Arc::new(crate::media::TranscriptSources),
        Arc::new(UiJobListener),
        Arc::new(AtomicBool::new(false)),
    )
    .await;
}
