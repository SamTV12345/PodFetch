use crate::episodes::PodcastEpisodeEntity as PodcastEpisode;
use crate::events::{
    CastEndedMessage, CastEndedReason, CastStatusMessage, OpmlAddedMessage, OpmlErrorMessage,
    PodcastAddedMessage, PodcastEpisodeDeleteMessage, PodcastEpisodeOfflineAvailableMessage,
    PodcastEpisodesAdded, PodcastRefreshedMessage, PodcastType, TranscriptionStatusMessage,
};
use crate::podcast::PodcastDto;
use crate::podcast::map_podcast_to_dto;
use crate::podcast_episode_dto::PodcastEpisodeDto;
use common_infrastructure::runtime::MAIN_ROOM;
use futures::executor::block_on;
use podfetch_cast::{CastSessionId, CastStatus};
use podfetch_catalog::persistence::podcast::PodcastEntity as Podcast;
use podfetch_library::domain::favorite_podcast_episode::FavoritePodcastEpisode;
use serde::Serialize;
use socketioxide::SocketIo;
use std::sync::{Arc, OnceLock};

/// The UI's Socket.io connection: broadcasts to the web UI and the
/// audiobookshelf clients.
///
/// One per application, cloned to everything that broadcasts. The socket
/// layer is attached when the router is built; until then (and in processes
/// without a server, such as the command line) broadcasts are skipped.
#[derive(Debug, Clone, Default)]
pub struct ChatServerHandle {
    io: Arc<OnceLock<SocketIo>>,
    urls: crate::url_rewriting::UrlConfig,
}

impl ChatServerHandle {
    pub fn new(urls: crate::url_rewriting::UrlConfig) -> Self {
        Self {
            io: Arc::default(),
            urls,
        }
    }

    /// Connects the handle to the socket layer of the running server.
    pub fn attach(&self, io: SocketIo) {
        if self.io.set(io).is_err() {
            tracing::warn!("Socket.io layer was attached twice; keeping the first");
        }
    }

    /// The socket layer, once attached.
    pub fn io(&self) -> Option<&SocketIo> {
        self.io.get()
    }

    fn send_broadcast_sync<T>(&self, room_id: &str, msg: &T, event: impl AsRef<str>)
    where
        T: ?Sized + Serialize,
    {
        let room_id = format!("/{room_id}");
        let Some(socket) = self.io.get() else {
            tracing::warn!(
                "Skipping websocket broadcast for event '{}' because socket layer is not initialized",
                event.as_ref()
            );
            return;
        };
        let Some(namespace) = socket.of(room_id) else {
            tracing::warn!(
                "Skipping websocket broadcast for event '{}' because namespace is unavailable",
                event.as_ref()
            );
            return;
        };
        if let Err(err) = block_on(namespace.emit(event.as_ref(), msg)) {
            tracing::warn!(
                "Websocket broadcast failed for event '{}': {}",
                event.as_ref(),
                err
            );
        }
    }

    pub fn broadcast_podcast_episode_offline_available(
        &self,
        podcast_episode: &PodcastEpisode,
        podcast: &Podcast,
    ) {
        let podcast_episode: PodcastEpisodeDto = PodcastEpisodeDto::from_episode_with_user(
            &self.urls,
            podcast_episode.clone(),
            None,
            None::<FavoritePodcastEpisode>,
            "",
        );
        let podcast: PodcastDto = map_podcast_to_dto(podcast.clone().into(), "");
        self.send_broadcast_sync(
            MAIN_ROOM,
            &PodcastEpisodeOfflineAvailableMessage::<PodcastDto, PodcastEpisodeDto> {
                podcast,
                type_of: PodcastType::AddPodcastEpisode,
                podcast_episode,
            },
            "offlineAvailable",
        );
    }

    pub fn broadcast_podcast_refreshed(&self, podcast: &Podcast) {
        let podcast: PodcastDto = map_podcast_to_dto(podcast.clone().into(), "");
        self.send_broadcast_sync(
            MAIN_ROOM,
            &PodcastRefreshedMessage::<PodcastDto> {
                type_of: PodcastType::RefreshPodcast,
                message: format!("Podcast {} has been refreshed", podcast.name),
                podcast,
            },
            "refreshedPodcast",
        );
    }

    pub fn broadcast_opml_error(&self, message: String) {
        self.send_broadcast_sync(
            MAIN_ROOM,
            &OpmlErrorMessage {
                type_of: PodcastType::OpmlErrored,
                message,
            },
            "opmlError",
        );
    }

    pub fn broadcast_opml_added(&self, podcast: &Podcast) {
        let podcast: PodcastDto = map_podcast_to_dto(podcast.clone().into(), "");
        self.send_broadcast_sync(
            MAIN_ROOM,
            &OpmlAddedMessage::<PodcastDto> {
                type_of: PodcastType::OpmlAdded,
                message: format!("Podcast {} has been added", podcast.name),
                podcast,
            },
            "opmlAdded",
        );
    }

    pub fn broadcast_podcast_episode_deleted_locally(&self, podcast_episode: &PodcastEpisode) {
        self.send_broadcast_sync(
            MAIN_ROOM,
            &PodcastEpisodeDeleteMessage {
                podcast_episode: PodcastEpisodeDto::from_episode_with_user(
                    &self.urls,
                    podcast_episode.clone(),
                    None,
                    None::<FavoritePodcastEpisode>,
                    "",
                ),
                type_of: PodcastType::DeletePodcastEpisode,
                message: "Deleted podcast episode locally".to_string(),
            },
            "deletedPodcastEpisodeLocally",
        );
    }

    pub fn broadcast_podcast_downloaded(&self, podcast: Podcast) {
        let podcast_name = podcast.name.clone();
        let podcast: PodcastDto = map_podcast_to_dto(podcast.into(), "");
        self.send_broadcast_sync(
            MAIN_ROOM,
            &PodcastAddedMessage::<PodcastDto> {
                type_of: PodcastType::AddPodcast,
                message: format!("Podcast {podcast_name} has been added"),
                podcast,
            },
            "addedPodcast",
        );
    }

    /// Push a single cast status snapshot to subscribers. The session owner
    /// filters by `session.session_id` on the client. The current namespace
    /// model does not split by user, so we broadcast to MAIN_ROOM and rely
    /// on the orchestrator to only emit for sessions it owns.
    pub fn broadcast_cast_status(&self, status: CastStatus) {
        self.send_broadcast_sync(MAIN_ROOM, &CastStatusMessage { status }, "cast:status");
    }

    pub fn broadcast_cast_ended(&self, session_id: CastSessionId, reason: CastEndedReason) {
        self.send_broadcast_sync(
            MAIN_ROOM,
            &CastEndedMessage { session_id, reason },
            "cast:ended",
        );
    }

    pub fn broadcast_added_podcast_episodes(
        &self,
        podcast: &Podcast,
        episodes: Vec<PodcastEpisode>,
    ) {
        let podcast: PodcastDto = map_podcast_to_dto(podcast.clone().into(), "");
        let podcast_name = podcast.name.clone();
        let podcast_episodes: Vec<PodcastEpisodeDto> = episodes
            .into_iter()
            .map(|episode| {
                PodcastEpisodeDto::from_episode_with_user(
                    &self.urls,
                    episode,
                    None,
                    None::<FavoritePodcastEpisode>,
                    "",
                )
            })
            .collect();
        self.send_broadcast_sync(
            MAIN_ROOM,
            &PodcastEpisodesAdded::<PodcastDto, PodcastEpisodeDto> {
                podcast_episodes,
                podcast,
                type_of: PodcastType::AddPodcastEpisodes,
                message: format!("Added podcast episodes: {podcast_name}"),
            },
            "addedEpisodes",
        );
    }

    /// Broadcasts a transcription job's status change (`pending` after a
    /// retryable failure, `running`, `done`, or `failed`) so the UI can show
    /// live progress for an in-flight generated transcript.
    pub fn broadcast_transcription_status(
        &self,
        episode_id: &str,
        status: &str,
        error: Option<&str>,
    ) {
        self.send_broadcast_sync(
            MAIN_ROOM,
            &TranscriptionStatusMessage {
                episode_id: episode_id.to_string(),
                status: status.to_string(),
                error: error.map(ToString::to_string),
            },
            "transcriptionStatus",
        );
    }
}
