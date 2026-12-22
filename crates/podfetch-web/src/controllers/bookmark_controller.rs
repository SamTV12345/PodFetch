use crate::app_state::AppState;
use crate::controllers::podcast_episode_controller::resolve_episode_uuid;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use common_infrastructure::error::ErrorSeverity::Info;
use common_infrastructure::error::{CustomError, CustomErrorInner};
use podfetch_identity::api::Principal;
use podfetch_library::dto::bookmark::{Bookmark, BookmarkCreate};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

#[utoipa::path(
    get,
    path = "/podcasts/episodes/{id}/bookmarks",
    responses((status = 200, description = "The user's bookmarks in the episode, in its order.", body = [Bookmark])),
    tag = "podcast_episodes"
)]
pub async fn get_bookmarks(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<Vec<Bookmark>>, CustomError> {
    let episode_id = resolve_episode_uuid(&state.episodes, &id)?;
    state
        .bookmark_service
        .list(requester.id.into(), episode_id)
        .map(Json)
}

#[utoipa::path(
    post,
    path = "/podcasts/episodes/{id}/bookmarks",
    request_body = BookmarkCreate,
    responses(
        (status = 200, description = "Sets a bookmark in the episode.", body = Bookmark),
        (status = 400, description = "A negative position or a note that is too long."),
        (status = 404, description = "No episode with this id.")
    ),
    tag = "podcast_episodes"
)]
pub async fn create_bookmark(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    Json(create): Json<BookmarkCreate>,
) -> Result<Json<Bookmark>, CustomError> {
    let episode_id = resolve_episode_uuid(&state.episodes, &id)?;
    if state
        .episodes
        .get_podcast_episode_by_internal_id(episode_id)?
        .is_none()
    {
        return Err(CustomErrorInner::NotFound(Info).into());
    }
    state
        .bookmark_service
        .create(requester.id.into(), episode_id, &create)
        .map(Json)
}

#[utoipa::path(
    delete,
    path = "/bookmarks/{id}",
    responses(
        (status = 204, description = "The bookmark is gone."),
        (status = 404, description = "The user has no bookmark with this id.")
    ),
    tag = "podcast_episodes"
)]
pub async fn delete_bookmark(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
) -> Result<StatusCode, CustomError> {
    let id = Uuid::parse_str(&id).map_err(|_| CustomErrorInner::NotFound(Info))?;
    state.bookmark_service.delete(requester.id.into(), id)?;
    Ok(StatusCode::NO_CONTENT)
}

pub fn get_bookmark_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_bookmarks, create_bookmark))
        .routes(routes!(delete_bookmark))
}
