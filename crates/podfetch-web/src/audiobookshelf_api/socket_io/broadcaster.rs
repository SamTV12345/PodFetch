//! Thin wrapper that emits typed audiobookshelf events into the global
//! socket.io instance, scoped by per-user rooms.
//!
//! Per-user routing follows audiobookshelf's `clientEmitter(userId, ...)`
//! semantics: every connected socket for a user has joined the room named by
//! the user's id (as a string). Emissions target that room so all of a user's
//! devices receive the same event.

use crate::audiobookshelf_api::socket_io::events::{
    self, EVENT_LIBRARY_ADDED, EVENT_LIBRARY_REMOVED, EVENT_LIBRARY_UPDATED,
    EVENT_USER_ITEM_PROGRESS_UPDATED, EVENT_USER_UPDATED,
};
use crate::server::ChatServerHandle;
use podfetch_audiobooks::account::Account as User;
use podfetch_audiobooks::domain::library::Library;
use podfetch_audiobooks::domain::media_progress::MediaProgress;

pub fn user_room(user_id: uuid::Uuid) -> String {
    user_id.to_string()
}

/// Emit `user_item_progress_updated` to all of the given user's sockets.
/// No-op when the socket.io layer is not yet initialised (tests, startup).
pub fn emit_progress_updated(
    ui: &ChatServerHandle,
    user_id: uuid::Uuid,
    progress: &MediaProgress,
    session_id: &str,
    device_description: &str,
) {
    let payload = events::build_progress_updated_payload(progress, session_id, device_description);
    emit_to_user_room(ui, user_id, EVENT_USER_ITEM_PROGRESS_UPDATED, payload);
}

pub fn emit_user_updated(ui: &ChatServerHandle, user: &User, media_progress: &[MediaProgress]) {
    let payload = events::build_user_updated_payload(user, media_progress);
    emit_to_user_room(ui, user.id, EVENT_USER_UPDATED, payload);
}

pub fn emit_library_added(ui: &ChatServerHandle, library: &Library) {
    let payload = events::build_library_payload(library);
    emit_broadcast(ui, EVENT_LIBRARY_ADDED, payload);
}

pub fn emit_library_updated(ui: &ChatServerHandle, library: &Library) {
    let payload = events::build_library_payload(library);
    emit_broadcast(ui, EVENT_LIBRARY_UPDATED, payload);
}

pub fn emit_library_removed(ui: &ChatServerHandle, library: &Library) {
    let payload = events::build_library_payload(library);
    emit_broadcast(ui, EVENT_LIBRARY_REMOVED, payload);
}

pub fn emit_item_event(ui: &ChatServerHandle, event: &str, payload: serde_json::Value) {
    emit_broadcast(ui, event, payload);
}

fn emit_to_user_room(
    ui: &ChatServerHandle,
    user_id: uuid::Uuid,
    event: &str,
    payload: serde_json::Value,
) {
    let Some(io) = ui.io() else {
        tracing::trace!(
            "audiobookshelf socket.io not initialised; dropping event {event} for user {user_id}"
        );
        return;
    };
    let room = user_room(user_id);
    let event = event.to_string();
    let io_handle = io.clone();
    tokio::spawn(async move {
        if let Err(e) = io_handle
            .to(room.clone())
            .emit(event.clone(), &payload)
            .await
        {
            tracing::warn!("audiobookshelf socket.io emit({event}) to {room} failed: {e:?}");
        }
    });
}

fn emit_broadcast(ui: &ChatServerHandle, event: &str, payload: serde_json::Value) {
    let Some(io) = ui.io() else {
        tracing::trace!("audiobookshelf socket.io not initialised; dropping broadcast {event}");
        return;
    };
    let event = event.to_string();
    let io_handle = io.clone();
    tokio::spawn(async move {
        if let Err(e) = io_handle.emit(event.clone(), &payload).await {
            tracing::warn!("audiobookshelf socket.io broadcast({event}) failed: {e:?}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_room_is_string_id_per_upstream_clientemitter() {
        let id = uuid::Uuid::from_u128(42);
        assert_eq!(user_room(id), id.to_string());
        assert_eq!(user_room(uuid::Uuid::nil()), uuid::Uuid::nil().to_string());
    }

    #[test]
    fn emit_progress_no_op_when_layer_unset_does_not_panic() {
        // Before the socket layer is attached we must degrade
        // gracefully rather than crash the request that triggered it.
        let now = chrono::Utc::now().naive_utc();
        let progress = MediaProgress {
            id: "abc".to_string(),
            user_id: uuid::Uuid::from_u128(1),
            library_item_id: "li_pod_1".to_string(),
            episode_id: Some("ep_1".to_string()),
            media_type: "podcast".to_string(),
            duration: 10.0,
            current_time: 1.0,
            progress: 0.1,
            is_finished: false,
            hide_from_continue_listening: false,
            last_update: now,
            started_at: now,
            finished_at: None,
        };
        emit_progress_updated(
            &ChatServerHandle::default(),
            uuid::Uuid::from_u128(1),
            &progress,
            "play_x",
            "Test Device",
        );
    }
}
