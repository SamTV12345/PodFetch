//! Event handlers of the transcripts context.

use crate::backend::TranscriptionBackend;
use crate::inbound::EpisodeDownloaded;
use crate::service::{TranscriptEpisode, TranscriptService};
use common_infrastructure::error::CustomError;
use podfetch_events::{EventBus, HandlerError};
use std::sync::Arc;
use uuid::Uuid;

pub const ON_DOWNLOAD: &str = "transcripts.on_download";

/// What the transcripts need to know about a downloaded episode, from the
/// contexts that own it.
pub trait DownloadedEpisodes: Send + Sync {
    /// Where the episode's audio is stored (media library), if it is.
    fn audio_path(&self, episode_id: Uuid) -> Result<Option<String>, CustomError>;
    /// Whether the podcast generates a transcript for each download.
    fn auto_transcribe(&self, podcast_id: Uuid) -> Result<bool, CustomError>;
}

/// Registers the handlers of this context. Generation jobs are only enqueued
/// while a transcription service is set up in `backend`.
pub fn subscribe(
    bus: &EventBus,
    service: Arc<TranscriptService>,
    episodes: Arc<dyn DownloadedEpisodes>,
    backend: Arc<TranscriptionBackend>,
) {
    bus.subscribe::<EpisodeDownloaded, _, _>(ON_DOWNLOAD, move |event, _| {
        let service = service.clone();
        let episodes = episodes.clone();
        let backend = backend.clone();
        async move {
            tokio::task::spawn_blocking(move || {
                after_download(
                    &service,
                    episodes.as_ref(),
                    backend.is_configured()?,
                    &event,
                )
            })
            .await
            .map_err(|e| HandlerError::retry(e.to_string()))?
            .map_err(|e| HandlerError::retry(e.to_string()))
        }
    });
}

/// After a download: archives and parses the feed's transcripts next to the
/// audio, and enqueues a generated transcript when the podcast wants one
/// and no feed transcript will do. Repeating it changes nothing: only
/// pending transcripts are processed and a job is enqueued once.
pub fn after_download(
    service: &TranscriptService,
    episodes: &dyn DownloadedEpisodes,
    transcription_configured: bool,
    event: &EpisodeDownloaded,
) -> Result<(), CustomError> {
    let Some(episode_id) = event
        .catalog_episode_id
        .as_deref()
        .and_then(|id| Uuid::parse_str(id).ok())
    else {
        tracing::warn!("Download event without catalog episode id, no transcripts processed");
        return Ok(());
    };
    let Some(audio_path) = episodes.audio_path(episode_id)? else {
        // Removed again before the event was handled.
        return Ok(());
    };
    service.process_pending_after_download(
        &TranscriptEpisode {
            id: episode_id,
            file_episode_path: Some(audio_path.clone()),
        },
        &audio_path,
    )?;

    let podcast_id = Uuid::parse_str(&event.podcast_id).ok();
    if transcription_configured
        && podcast_id.map_or(Ok(false), |id| episodes.auto_transcribe(id))?
        && service.needs_generated_transcript(episode_id)?
    {
        service.enqueue_job(episode_id)?;
    }
    Ok(())
}
