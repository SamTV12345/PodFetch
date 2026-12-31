//! Background job worker for Whisper-generated transcripts.
//!
//! [`process_one_job`] is the synchronous, testable core: claim the oldest
//! pending [`TranscriptionJob`], transcribe its episode's local audio file
//! through a [`WhisperClient`], and persist the result via
//! [`TranscriptService::store_generated`]. [`run_worker`] is the
//! thin loop that drives it forever, on a thread of its own since
//! `WhisperClient::transcribe` is a blocking HTTP call that can legitimately
//! run for hours.

use crate::backend::TranscriptionBackend;
use crate::domain::{TranscriptionJob, TranscriptionJobRepository, TranscriptionJobStatus};
use crate::handlers::DownloadedEpisodes;
use crate::service::{TranscriptEpisode, TranscriptService};
use crate::whisper_client::WhisperClient;
use common_infrastructure::config::TranscriptionConfig;
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorSeverity};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

/// After this many failed attempts a job is given up on (`failed`) instead of
/// being put back on the queue (`pending`).
const MAX_ATTEMPTS: i32 = 3;
/// How long the async loop sleeps after finding no pending job.
const POLL_INTERVAL: Duration = Duration::from_secs(15);

/// Told when a transcription job changes its status (the UI shows it).
pub trait JobListener: Send + Sync {
    fn status_changed(&self, episode_id: &str, status: &str, error: Option<&str>);
}

/// Processes at most one pending transcription job.
///
/// Returns `Ok(false)` when the queue is empty (the caller decides whether to
/// sleep). Returns `Ok(true)` whenever a job was claimed, regardless of
/// whether transcription itself succeeded — a Whisper/IO failure is recorded
/// on the job row (`pending` with an `error` while `attempts < 3`, `failed`
/// once `attempts` reaches 3) rather than bubbled up, mirroring how
/// `TranscriptService::process_pending_for_episode` never lets one broken
/// transcript abort the rest of the queue. Only a genuine repository error
/// while claiming/updating the job itself propagates as `Err`.
pub fn process_one_job(
    job_repo: &dyn TranscriptionJobRepository<Error = CustomError>,
    service: &TranscriptService,
    client: &WhisperClient,
    episodes: &dyn DownloadedEpisodes,
    listener: &dyn JobListener,
) -> Result<bool, CustomError> {
    let Some(job) = job_repo.next_pending()? else {
        return Ok(false);
    };
    let episode_id = job.episode_id.to_string();

    job_repo.set_status(job.id, TranscriptionJobStatus::Running, None)?;
    listener.status_changed(&episode_id, TranscriptionJobStatus::Running.as_str(), None);

    if let Err(err) = transcribe_job(&job, service, client, episodes) {
        let error_message = err.to_string();
        let attempts = job_repo.increment_attempts(job.id)?;
        let (status, error_for_broadcast) = if attempts >= MAX_ATTEMPTS {
            (TranscriptionJobStatus::Failed, Some(error_message.as_str()))
        } else {
            (
                TranscriptionJobStatus::Pending,
                Some(error_message.as_str()),
            )
        };
        job_repo.set_status(job.id, status.clone(), error_for_broadcast)?;
        listener.status_changed(&episode_id, status.as_str(), error_for_broadcast);
        return Ok(true);
    }

    job_repo.set_status(job.id, TranscriptionJobStatus::Done, None)?;
    listener.status_changed(&episode_id, TranscriptionJobStatus::Done.as_str(), None);
    Ok(true)
}

/// Loads the job's episode, sends its local audio file to Whisper, and
/// stores the resulting segments as the episode's generated transcript.
fn transcribe_job(
    job: &TranscriptionJob,
    service: &TranscriptService,
    client: &WhisperClient,
    episodes: &dyn DownloadedEpisodes,
) -> Result<(), CustomError> {
    let audio_path = episodes.audio_path(job.episode_id)?.ok_or_else(|| {
        CustomError::from(CustomErrorInner::Conflict(
            "cannot transcribe: episode has no downloaded audio file".to_string(),
            ErrorSeverity::Warning,
        ))
    })?;

    let (segments, language) = client.transcribe(Path::new(&audio_path))?;
    service.store_generated(
        &TranscriptEpisode {
            id: job.episode_id,
            file_episode_path: Some(audio_path),
        },
        segments,
        language,
    )
}

/// Works through the transcription jobs until `stop` is set: resets jobs a
/// crash left running, then claims and transcribes one job after another,
/// sleeping while the queue is empty or no service is set up. Each job uses
/// the service as it is set up when the job starts.
pub async fn run_worker(
    backend: Arc<TranscriptionBackend>,
    job_repo: Arc<dyn TranscriptionJobRepository<Error = CustomError>>,
    service: Arc<TranscriptService>,
    episodes: Arc<dyn DownloadedEpisodes>,
    listener: Arc<dyn JobListener>,
    stop: Arc<std::sync::atomic::AtomicBool>,
) {
    use std::sync::atomic::Ordering;

    match job_repo.reset_running_to_pending() {
        Ok(0) => {}
        Ok(reset) => {
            tracing::info!(
                "Reset {reset} stuck transcription job(s) from running back to pending at startup"
            );
        }
        Err(err) => tracing::error!("Failed to reset stuck transcription jobs at startup: {err}"),
    }

    // A thread of its own, not `spawn_blocking`: the runtime waits for its
    // blocking tasks on shutdown, so a running (or idle) worker would keep the
    // server from ever exiting. A job cut off this way is picked up again by
    // the reset above.
    let (done, finished) = tokio::sync::oneshot::channel::<()>();
    let worker = move || {
        // Sleeps in small slices so a stop request never waits a full poll interval.
        let sleep_unless_stopped = |stop: &std::sync::atomic::AtomicBool| {
            let slice = Duration::from_millis(200);
            let mut slept = Duration::ZERO;
            while slept < POLL_INTERVAL && !stop.load(Ordering::Relaxed) {
                std::thread::sleep(slice);
                slept += slice;
            }
        };

        let mut client: Option<(TranscriptionConfig, WhisperClient)> = None;
        while !stop.load(Ordering::Relaxed) {
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let Some(config) = backend.current()? else {
                    return Ok(false);
                };
                if client.as_ref().is_none_or(|(used, _)| *used != config) {
                    client = Some((config.clone(), WhisperClient::new(config)));
                }
                let Some((_, client)) = &client else {
                    return Ok(false);
                };
                process_one_job(
                    job_repo.as_ref(),
                    service.as_ref(),
                    client,
                    episodes.as_ref(),
                    listener.as_ref(),
                )
            }));
            match result {
                Ok(Ok(true)) => {}
                Ok(Ok(false)) => sleep_unless_stopped(&stop),
                Ok(Err(err)) => {
                    tracing::error!("Transcription worker: job processing failed: {err}");
                    sleep_unless_stopped(&stop);
                }
                Err(_) => {
                    tracing::error!("Transcription worker: job processing panicked");
                    sleep_unless_stopped(&stop);
                }
            }
        }
        let _ = done.send(());
    };
    if let Err(err) = std::thread::Builder::new()
        .name("transcription".to_owned())
        .spawn(worker)
    {
        tracing::error!("Could not start the transcription worker: {err}");
        return;
    }

    if finished.await.is_err() {
        tracing::error!("Transcription worker stopped unexpectedly");
    }
}

// Test code: a panic fails the test. (Clippy does not see `cfg(all(test, ..))`
// modules as tests, so the lint is allowed here explicitly.)
#[cfg(all(test, feature = "sqlite"))]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use crate::domain::{PodcastEpisodeTranscriptRepository, TranscriptSource, TranscriptStatus};
    use crate::persistence::DieselPodcastEpisodeTranscriptRepository;
    use crate::persistence::{
        PodcastEpisodeTranscriptRepositoryImpl, TranscriptionJobRepositoryImpl,
    };
    use axum::Router;
    use axum::routing::post;

    use common_infrastructure::config::TranscriptionConfig;

    use diesel::prelude::*;
    use podfetch_persistence::schema::{podcast_episodes, podcasts};
    use std::collections::HashMap;
    use std::sync::Mutex;
    use uuid::Uuid;

    /// Regression test for the startup panic that silently killed the worker:
    /// `reqwest::blocking::Client` must never touch the async runtime (see
    /// `run_worker`). The worker task must still be alive and
    /// polling after startup instead of having died on a construction panic.
    #[tokio::test]
    async fn worker_survives_startup_inside_the_async_runtime() {
        let _guard = lock_and_prepare_db();
        let backend = unreachable_backend();

        let stop = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let handle = tokio::spawn(run_worker(
            Arc::new(backend),
            Arc::new(job_repo()),
            Arc::new(transcript_service()),
            Arc::new(SeededFiles),
            Arc::new(Silent),
            stop.clone(),
        ));
        tokio::time::sleep(Duration::from_millis(400)).await;
        assert!(
            !handle.is_finished(),
            "worker task ended right after startup — it should be alive and polling"
        );
        stop.store(true, std::sync::atomic::Ordering::Relaxed);
        handle.await.unwrap();
    }

    #[test]
    fn the_runtime_shuts_down_while_the_worker_is_running() {
        let _guard = lock_and_prepare_db();
        let (done, finished) = std::sync::mpsc::channel();
        let (repo, service) = (Arc::new(job_repo()), Arc::new(transcript_service()));
        let backend = Arc::new(unreachable_backend());
        std::thread::spawn(move || {
            let runtime = tokio::runtime::Runtime::new().expect("build runtime");
            let worker = runtime.spawn(run_worker(
                backend,
                repo,
                service,
                Arc::new(SeededFiles),
                Arc::new(Silent),
                Arc::new(std::sync::atomic::AtomicBool::new(false)),
            ));
            runtime.block_on(async { tokio::time::sleep(Duration::from_millis(400)).await });
            worker.abort();
            drop(runtime);
            let _ = done.send(());
        });
        finished
            .recv_timeout(Duration::from_secs(10))
            .expect("the runtime must not wait for the worker");
    }

    use crate::test_db::database;

    fn unreachable_backend() -> TranscriptionBackend {
        TranscriptionBackend::new(
            common_infrastructure::config::TranscriptionEnvironment {
                base_url: Some("http://127.0.0.1:1".to_string()),
                ..Default::default()
            },
            Arc::new(crate::persistence::StoredBackendRepositoryImpl::new(
                database(),
            )),
        )
    }

    fn get_connection() -> impl std::ops::DerefMut<Target = common_infrastructure::db::DBType> {
        database().connection().expect("test connection")
    }

    /// Where the seeded episodes' audio is (the media library's record).
    static AUDIO: Mutex<Option<HashMap<Uuid, String>>> = Mutex::new(None);

    struct SeededFiles;

    impl DownloadedEpisodes for SeededFiles {
        fn audio_path(&self, episode_id: Uuid) -> Result<Option<String>, CustomError> {
            Ok(AUDIO
                .lock()
                .unwrap()
                .as_ref()
                .and_then(|audio| audio.get(&episode_id).cloned()))
        }
        fn auto_transcribe(&self, _: Uuid) -> Result<bool, CustomError> {
            Ok(false)
        }
    }

    struct Silent;

    impl JobListener for Silent {
        fn status_changed(&self, _: &str, _: &str, _: Option<&str>) {}
    }

    struct NoLanguages;

    impl crate::service::PodcastLanguages for NoLanguages {
        fn language_of_episode(&self, _: Uuid) -> Option<String> {
            None
        }
    }

    /// The test's own database. The seeded lookups are shared but keyed by
    /// episode id, so parallel tests don't see each other's entries.
    fn lock_and_prepare_db() -> crate::test_db::TestDatabase {
        AUDIO.lock().unwrap().get_or_insert_with(HashMap::new);
        crate::test_db::setup()
    }

    #[derive(Insertable)]
    #[diesel(table_name = podcasts)]
    struct SeedPodcast {
        id: String,
        name: String,
        directory_id: String,
        rssfeed: String,
        image_url: String,
        active: bool,
        original_image_url: String,
        directory_name: String,
    }

    #[derive(Insertable)]
    #[diesel(table_name = podcast_episodes)]
    struct SeedEpisode {
        id: String,
        podcast_id: String,
        episode_id: String,
        name: String,
        url: String,
        date_of_recording: String,
        image_url: String,
        total_time: i32,
        description: String,
        guid: String,
        episode_numbering_processed: bool,
    }

    fn seed_podcast() -> Uuid {
        let id = Uuid::new_v4();
        diesel::insert_into(podcasts::table)
            .values(SeedPodcast {
                id: id.to_string(),
                name: format!("Test Podcast {id}"),
                directory_id: Uuid::new_v4().to_string(),
                rssfeed: format!("https://example.com/feed/{id}.xml"),
                image_url: "https://example.com/img.png".to_string(),
                active: true,
                original_image_url: "https://example.com/img.png".to_string(),
                directory_name: format!("podcast-{id}"),
            })
            .execute(&mut *get_connection())
            .expect("seed podcast");
        id
    }

    fn seed_episode(podcast_id: Uuid, file_episode_path: Option<&str>) -> Uuid {
        let id = Uuid::new_v4();
        diesel::insert_into(podcast_episodes::table)
            .values(SeedEpisode {
                id: id.to_string(),
                podcast_id: podcast_id.to_string(),
                episode_id: Uuid::new_v4().to_string(),
                name: "Test Episode".to_string(),
                url: format!("https://example.com/ep/{id}.mp3"),
                date_of_recording: "2024-01-01".to_string(),
                image_url: "https://example.com/ep.png".to_string(),
                total_time: 3600,
                description: "Test description".to_string(),
                guid: Uuid::new_v4().to_string(),
                episode_numbering_processed: false,
            })
            .execute(&mut *get_connection())
            .expect("seed episode");
        if let Some(path) = file_episode_path {
            AUDIO
                .lock()
                .unwrap()
                .get_or_insert_with(HashMap::new)
                .insert(id, path.to_string());
        }
        id
    }

    fn temp_episode_dir() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("podfetch-worker-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).expect("create temp episode dir");
        dir
    }

    fn transcript_service() -> TranscriptService {
        TranscriptService::new(
            Arc::new(PodcastEpisodeTranscriptRepositoryImpl::new(database())),
            Arc::new(TranscriptionJobRepositoryImpl::new(database())),
            podfetch_storage::FileHandleWrapper::local(),
            Arc::new(NoLanguages),
            Arc::new("Test/1".to_string()),
        )
    }

    fn job_repo() -> TranscriptionJobRepositoryImpl {
        TranscriptionJobRepositoryImpl::new(database())
    }

    fn whisper_config(base_url: String) -> TranscriptionConfig {
        TranscriptionConfig {
            base_url,
            api_key: None,
            model: "whisper-1".to_string(),
            timeout: Duration::from_secs(30),
        }
    }

    fn spawn_mock_server(app: Router) -> String {
        let (addr_tx, addr_rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let rt = tokio::runtime::Runtime::new().expect("build mock server runtime");
            rt.block_on(async move {
                let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
                    .await
                    .expect("bind mock whisper server");
                addr_tx.send(listener.local_addr().unwrap()).unwrap();
                axum::serve(listener, app).await.unwrap();
            });
        });
        let addr = addr_rx.recv().expect("mock server address");
        format!("http://{addr}")
    }

    const VERBOSE_JSON_OK: &str = r#"{
        "language": "english",
        "segments": [
            {"start": 0.0, "end": 1.5, "text": "Hello from whisper"}
        ]
    }"#;

    // ── (a) no job -> Ok(false) ──────────────────────────────────────────

    #[test]
    fn process_one_job_returns_false_when_queue_is_empty() {
        let _guard = lock_and_prepare_db();
        let repo = job_repo();
        let service = transcript_service();
        let client = WhisperClient::new(whisper_config("http://127.0.0.1:0".to_string()));

        let found = process_one_job(&repo, &service, &client, &SeededFiles, &Silent)
            .expect("must not error on empty queue");
        assert!(!found, "no pending job must yield Ok(false)");
    }

    // ── (b) job + mock whisper server ok -> done + parsed generated transcript ──

    #[test]
    fn process_one_job_transcribes_successfully_and_marks_job_done() {
        let _guard = lock_and_prepare_db();
        let repo = job_repo();
        let service = transcript_service();

        let podcast_id = seed_podcast();
        let dir = temp_episode_dir();
        let audio_path = dir.join("episode.mp3");
        std::fs::write(&audio_path, b"fake-audio").unwrap();
        let episode_id = seed_episode(podcast_id, Some(audio_path.to_str().unwrap()));

        let app = Router::new().route(
            "/v1/audio/transcriptions",
            post(|| async { ([("content-type", "application/json")], VERBOSE_JSON_OK) }),
        );
        let base_url = spawn_mock_server(app);
        let client = WhisperClient::new(whisper_config(base_url));

        let job = repo
            .enqueue(episode_id)
            .expect("enqueue")
            .expect("job created");

        let found = process_one_job(&repo, &service, &client, &SeededFiles, &Silent)
            .expect("process_one_job");
        assert!(found, "a pending job must be picked up");

        let updated_job = repo
            .get_by_episode_id(episode_id)
            .expect("get_by_episode_id")
            .expect("job row still exists");
        assert_eq!(updated_job.id, job.id);
        assert_eq!(updated_job.status, TranscriptionJobStatus::Done);
        assert_eq!(
            updated_job.attempts, 0,
            "a successful attempt must not increment attempts"
        );

        let transcript_repo = DieselPodcastEpisodeTranscriptRepository::new(database());
        let transcripts = transcript_repo
            .get_by_episode_id(episode_id)
            .expect("get transcripts");
        let generated = transcripts
            .iter()
            .find(|t| t.source == TranscriptSource::Generated)
            .expect("a generated transcript row must exist");
        assert_eq!(generated.status, TranscriptStatus::Parsed);
        assert!(
            generated.is_preferred,
            "the only parsed transcript must become preferred"
        );

        let expected_vtt_path = dir.join("episode.transcript.generated.vtt");
        assert_eq!(generated.file_path.as_deref(), expected_vtt_path.to_str());
        assert!(
            expected_vtt_path.exists(),
            "the generated VTT file must be archived on disk"
        );
        let vtt_contents = std::fs::read_to_string(&expected_vtt_path).unwrap();
        assert!(vtt_contents.contains("Hello from whisper"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    // ── (c) whisper error: attempts < 3 -> pending, attempts == 3 -> failed ──

    #[test]
    fn process_one_job_puts_job_back_to_pending_while_attempts_below_three() {
        let _guard = lock_and_prepare_db();
        let repo = job_repo();
        let service = transcript_service();

        let podcast_id = seed_podcast();
        let dir = temp_episode_dir();
        let audio_path = dir.join("episode.mp3");
        std::fs::write(&audio_path, b"fake-audio").unwrap();
        let episode_id = seed_episode(podcast_id, Some(audio_path.to_str().unwrap()));

        let app = Router::new().route(
            "/v1/audio/transcriptions",
            post(|| async { axum::http::StatusCode::INTERNAL_SERVER_ERROR }),
        );
        let base_url = spawn_mock_server(app);
        let client = WhisperClient::new(whisper_config(base_url));

        repo.enqueue(episode_id)
            .expect("enqueue")
            .expect("job created");

        // First failed attempt: attempts becomes 1 (< 3) -> back to pending.
        let found = process_one_job(&repo, &service, &client, &SeededFiles, &Silent)
            .expect("process_one_job (1st attempt)");
        assert!(found);
        let after_first = repo.get_by_episode_id(episode_id).unwrap().unwrap();
        assert_eq!(after_first.attempts, 1);
        assert_eq!(after_first.status, TranscriptionJobStatus::Pending);
        assert!(after_first.error.is_some());

        // Second failed attempt: attempts becomes 2 (< 3) -> still pending.
        let found = process_one_job(&repo, &service, &client, &SeededFiles, &Silent)
            .expect("process_one_job (2nd attempt)");
        assert!(found);
        let after_second = repo.get_by_episode_id(episode_id).unwrap().unwrap();
        assert_eq!(after_second.attempts, 2);
        assert_eq!(after_second.status, TranscriptionJobStatus::Pending);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn process_one_job_marks_job_failed_once_attempts_reach_three() {
        let _guard = lock_and_prepare_db();
        let repo = job_repo();
        let service = transcript_service();

        let podcast_id = seed_podcast();
        let dir = temp_episode_dir();
        let audio_path = dir.join("episode.mp3");
        std::fs::write(&audio_path, b"fake-audio").unwrap();
        let episode_id = seed_episode(podcast_id, Some(audio_path.to_str().unwrap()));

        let app = Router::new().route(
            "/v1/audio/transcriptions",
            post(|| async { axum::http::StatusCode::INTERNAL_SERVER_ERROR }),
        );
        let base_url = spawn_mock_server(app);
        let client = WhisperClient::new(whisper_config(base_url));

        repo.enqueue(episode_id)
            .expect("enqueue")
            .expect("job created");

        for _ in 0..2 {
            process_one_job(&repo, &service, &client, &SeededFiles, &Silent)
                .expect("earlier attempt");
        }

        // Third failed attempt: attempts becomes 3 -> failed, with the error recorded.
        let found = process_one_job(&repo, &service, &client, &SeededFiles, &Silent)
            .expect("process_one_job (3rd attempt)");
        assert!(found);
        let after_third = repo.get_by_episode_id(episode_id).unwrap().unwrap();
        assert_eq!(after_third.attempts, 3);
        assert_eq!(after_third.status, TranscriptionJobStatus::Failed);
        assert!(after_third.error.is_some());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn process_one_job_fails_immediately_when_episode_has_no_local_audio_path() {
        let _guard = lock_and_prepare_db();
        let repo = job_repo();
        let service = transcript_service();

        let podcast_id = seed_podcast();
        let episode_id = seed_episode(podcast_id, None);
        let client = WhisperClient::new(whisper_config("http://127.0.0.1:0".to_string()));

        repo.enqueue(episode_id)
            .expect("enqueue")
            .expect("job created");

        let found = process_one_job(&repo, &service, &client, &SeededFiles, &Silent)
            .expect("process_one_job");
        assert!(found);
        let after = repo.get_by_episode_id(episode_id).unwrap().unwrap();
        assert_eq!(after.attempts, 1);
        assert_eq!(after.status, TranscriptionJobStatus::Pending);
        assert!(after.error.is_some());
    }
}
