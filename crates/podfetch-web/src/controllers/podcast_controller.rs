use crate::app_state::AppState;
use crate::auth_middleware::FeedApiKey;
use crate::background::spawn_detached;
use crate::controllers::id_resolver::{ResolvedId, parse_resolved_id};
use crate::services::podcast::service::PodcastService;
use crate::usecases::podcast_overview::{PodcastOverview, podcast_overview};
use axum::body::Body;
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::{Extension, Json, debug_handler};
use axum_extra::extract::OptionalQuery;
use common_infrastructure::config::{BASIC_AUTH, OIDC_AUTH};
use podfetch_identity::api::Principal;
use std::thread;

pub use crate::podcast::{
    DeletePodcast, OpmlModel, PodcastAddModel, PodcastFavorUpdateModel, PodcastRSSAddModel,
    PodcastSearchModelUtoipa, PodcastSearchReturn, PodcastUpdateNameRequest, ProxyPodcastParams,
    SearchType::{ITunes, Podindex},
};
use crate::podcast::{
    build_podcast_search_plan, ensure_podindex_configured, ensure_proxy_api_access,
    map_podcast_error, map_proxy_podcast_error, parse_search_type, require_admin,
    require_privileged, require_proxy_episode, sanitize_proxy_request_headers,
};
use crate::services::file::service::FileService;
use crate::url_rewriting::resolve_server_url_from_headers;
use common_infrastructure::config::is_env_var_present_and_true;
use common_infrastructure::request::add_basic_auth_headers_conditionally;
use podfetch_library::domain::favorite_podcast_episode::FavoritePodcastEpisode;
use podfetch_library::dto::filter::Filter;
use podfetch_media::naming::{NamingRules, Replacement};

/// Resolve a `{id}` podcast path segment (UUID or legacy integer) to the
/// loaded podcast, returning the canonical `Uuid` alongside it.
fn resolve_podcast(
    podcasts: &crate::services::podcast::service::PodcastService,
    id: &str,
) -> Result<
    (
        uuid::Uuid,
        podfetch_catalog::persistence::podcast::PodcastEntity,
    ),
    CustomError,
> {
    let podcast = match parse_resolved_id(id)? {
        ResolvedId::Uuid(uuid) => podcasts.get_podcast(uuid)?,
        ResolvedId::Legacy(legacy) => podcasts.get_podcast_by_legacy_id(legacy)?,
    };
    let uuid = uuid::Uuid::parse_str(&podcast.id)
        .map_err(|_| CustomErrorInner::NotFound(ErrorSeverity::Warning))?;
    Ok((uuid, podcast))
}

#[utoipa::path(
get,
path="/podcasts/filter",
responses(
(status = 200, description = "Gets the user specific filter.",body= Filter)),
tag="podcasts"
)]
pub async fn get_filter(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<Filter>, CustomError> {
    let filter = state
        .filter_service
        .get_filter_by_user_id(requester.id.into())?
        .unwrap_or(podfetch_library::dto::filter::default_podcast_filter());
    Ok(Json(filter))
}

#[utoipa::path(
get,
path="/podcasts/reverse/episode/{id}",
    responses(
(status = 200, description = "Does a reverse search of an episode id to find out the podcast it \
belongs to",body=
Vec<PodcastDto>)),
    tag="podcasts"
)]
pub async fn search_podcast_of_episode(
    State(state): State<AppState>,
    Path(id): Path<String>,
    headers: HeaderMap,
) -> Result<Json<PodcastDto>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let podcast = match parse_resolved_id(&id)? {
        ResolvedId::Uuid(uuid) => state.podcasts.get_podcast_by_episode_id(uuid)?,
        ResolvedId::Legacy(legacy) => {
            let episode = state
                .episodes
                .get_podcast_episode_by_legacy_id(legacy)?
                .ok_or_else(|| CustomErrorInner::NotFound(ErrorSeverity::Warning))?;
            let episode_uuid = uuid::Uuid::parse_str(&episode.id)
                .map_err(|_| CustomErrorInner::NotFound(ErrorSeverity::Warning))?;
            state.podcasts.get_podcast_by_episode_id(episode_uuid)?
        }
    };
    let dto = map_podcast_to_dto(podcast.into(), &server_url);
    Ok(Json(dto))
}

#[utoipa::path(
get,
path="/podcasts/search",
params(PodcastSearchModelUtoipa),
responses(
(status = 200, description = "Gets the podcasts matching the searching criteria",body=
Vec<PodcastDto>)),
tag="podcasts"
)]
pub async fn search_podcasts(
    State(state): State<AppState>,
    Query(query): Query<PodcastSearchModelUtoipa>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
) -> Result<Json<Vec<PodcastDto>>, CustomError> {
    let existing_filter = state
        .filter_service
        .get_filter_by_user_id(requester.id.into())?;
    let search_plan = build_podcast_search_plan(query, requester.id.into(), existing_filter);
    state.filter_service.save_filter(search_plan.filter)?;
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());

    if search_plan.favored_only {
        let podcasts = state.podcasts.search_podcasts_favored(
            search_plan.order,
            search_plan.title,
            search_plan.order_option,
            search_plan.user_id,
            search_plan.tag,
            api_key.as_deref(),
            &server_url,
        )?;
        Ok(Json(podcasts))
    } else {
        let podcasts = state.podcasts.search_podcasts(
            search_plan.order,
            search_plan.title,
            search_plan.order_option,
            search_plan.tag,
            &requester,
            api_key.as_deref(),
            &server_url,
        )?;
        Ok(Json(podcasts))
    }
}

#[utoipa::path(
get,
path="/podcasts/{id}",
responses(
(status = 200, description = "Find a podcast by its collection id", body = PodcastDto)
),
tag="podcasts"
)]
pub async fn find_podcast_by_id(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(user): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
) -> Result<Json<PodcastDto>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());

    let (podcast_uuid, podcast) = resolve_podcast(&state.podcasts, &id)?;
    let tags = state
        .tag_service
        .get_tags_of_podcast(podcast_uuid, user.id.into())?;
    let favorite = state
        .podcasts
        .get_favorite_state(user.id.into(), podcast_uuid)?;
    let podcast_dto = map_podcast_with_context_to_dto(
        &state.urls,
        podcast.into(),
        favorite,
        tags,
        api_key.as_deref(),
        &server_url,
    );
    Ok(Json(podcast_dto))
}

#[utoipa::path(
get,
path="/podcasts",
responses(
(status = 200, description = "Gets all stored podcasts as a list", body = [PodcastDto])
),
tag="podcasts"
)]
pub async fn find_all_podcasts(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
) -> Result<Json<Vec<PodcastDto>>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let podcasts = state
        .podcasts
        .get_podcasts(&requester, api_key.as_deref(), &server_url)?;

    Ok(Json(podcasts))
}

#[utoipa::path(
get,
path="/podcasts/overview",
responses(
(status = 200, description = "Unplayed episodes and the newest episode of every podcast that has episodes", body = [PodcastOverview])
),
tag="podcasts"
)]
pub async fn get_podcast_overview(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<Vec<PodcastOverview>>, CustomError> {
    podcast_overview(&state.database, &requester).map(Json)
}

#[utoipa::path(
get,
path="/podcasts/{type_of}/{podcast}/search",
responses(
(status = 200, description = "Finds a podcast from the itunes url.", body = PodcastSearchReturn)
),
tag="podcasts"
)]
pub async fn find_podcast(
    State(state): State<AppState>,
    Path(podcast_col): Path<(i32, String)>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<PodcastSearchReturn>, CustomError> {
    require_privileged::<CustomError>(requester.is_privileged_user()).map_err(map_podcast_error)?;

    let (type_of, podcast) = podcast_col;
    match parse_search_type::<CustomError>(type_of).map_err(map_podcast_error)? {
        ITunes => {
            let res;
            {
                tracing::debug!("Searching for podcast: {podcast}");
                res = PodcastService::find_podcast(&state.http, &podcast).await;
            }
            Ok(Json(PodcastSearchReturn::Itunes(res)))
        }
        Podindex => {
            ensure_podindex_configured::<CustomError>(
                !state.environment.podindex_api_key.is_empty()
                    && !state.environment.podindex_api_secret.is_empty(),
            )
            .map_err(map_podcast_error)?;

            Ok(Json(PodcastSearchReturn::Podindex(
                PodcastService::find_podcast_on_podindex(&state.http, &state.environment, &podcast)
                    .await?,
            )))
        }
    }
}

#[utoipa::path(
post,
path="/podcasts/itunes",
request_body=PodcastAddModel,
responses(
(status = 200, description = "Adds a podcast to the database.", body = PodcastDto)),
tag="podcasts"
)]
#[debug_handler]
pub async fn add_podcast(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    headers: HeaderMap,
    Json(track_id): Json<PodcastAddModel>,
) -> Result<Json<PodcastDto>, CustomError> {
    state.feeds.ensure_can_add(&requester, 1)?;
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let inserted = crate::subscriptions::subscribe_itunes(
        state.event_bus.clone(),
        state.broadcaster.clone(),
        state.feeds.clone(),
        track_id.track_id,
        Some(requester.id.into()),
    )
    .await?;
    Ok(Json(map_podcast_to_dto(inserted.into(), &server_url)))
}

#[utoipa::path(
post,
path="/podcasts/feed",
request_body = PodcastRSSAddModel,
responses(
(status = 200, description = "Adds a podcast by its feed url",body=PodcastDto)),
tag="podcasts"
)]
pub async fn add_podcast_by_feed(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    headers: HeaderMap,
    Json(rss_feed): Json<PodcastRSSAddModel>,
) -> Result<Json<PodcastDto>, CustomError> {
    state.feeds.ensure_can_add(&requester, 1)?;
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let inserted = crate::subscriptions::subscribe(
        state.event_bus.clone(),
        state.broadcaster.clone(),
        state.feeds.clone(),
        SubscribeRequest {
            feed_url: rss_feed.rss_feed_url,
            added_by: Some(requester.id.into()),
            ..SubscribeRequest::default()
        },
    )
    .await?;
    let res: PodcastDto = map_podcast_to_dto(inserted.into(), &server_url);

    Ok(Json(res))
}

#[utoipa::path(
post,
path="/podcasts/opml",
request_body=OpmlModel,
responses(
(status = 200, description = "Adds all podcasts of an opml podcast list to the database.")),
tag="podcasts"
)]
pub async fn import_podcasts_from_opml(
    State(state): State<AppState>,
    requester: Extension<Principal>,
    Json(opml): Json<OpmlModel>,
) -> Result<StatusCode, CustomError> {
    let feed_urls = podfetch_catalog::subscribe::opml_feed_urls(&opml.content)?;
    let feed_count = u32::try_from(feed_urls.len()).unwrap_or(u32::MAX);
    state.feeds.ensure_can_add(&requester, feed_count)?;

    let added_by = Some(requester.id);
    let bus = state.event_bus.clone();
    let ui = state.broadcaster.clone();
    let feeds = state.feeds.clone();
    spawn_detached("opml-import", move || async move {
        futures::future::join_all(feed_urls.into_iter().map(|feed_url| {
            import_opml_feed(
                bus.clone(),
                ui.clone(),
                feeds.clone(),
                feed_url,
                added_by.map(Into::into),
            )
        }))
        .await;
        Ok::<_, CustomError>(())
    });

    Ok(StatusCode::OK)
}

#[utoipa::path(
post,
path="/podcasts/podindex",
request_body=PodcastAddModel,
responses(
(status = 200, description = "Adds a podindex podcast to the database")),
tag="podcasts"
)]
pub async fn add_podcast_from_podindex(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Json(id): Json<PodcastAddModel>,
) -> Result<StatusCode, CustomError> {
    state.feeds.ensure_can_add(&requester, 1)?;
    ensure_podindex_configured::<CustomError>(state.feeds.directories().podindex_configured())
        .map_err(map_podcast_error)?;

    let added_by = Some(requester.id);
    let bus = state.event_bus.clone();
    let ui = state.broadcaster.clone();
    let feeds = state.feeds.clone();
    let track_id = id.track_id;
    spawn_detached("podindex-import", move || async move {
        crate::subscriptions::subscribe_podindex(bus, ui, feeds, track_id, added_by.map(Into::into))
            .await
            .map(|_| ())
    });
    Ok(StatusCode::OK)
}

#[utoipa::path(
get,
path="/podcasts/{podcast}/query",
params(("podcast", description="The podcast episode query parameter.")),
responses(
(status = 200, description = "Queries for a podcast episode by a query string", body = Vec<PodcastEpisodeDto>)),
tag="podcasts",)]
pub async fn query_for_podcast(
    State(state): State<AppState>,
    podcast: Path<String>,
    headers: HeaderMap,
) -> Result<Json<Vec<PodcastEpisodeDto>>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let res = state
        .episodes
        .search(&podcast)?
        .into_iter()
        .map(|p| {
            PodcastEpisodeDto::from_episode_with_user(
                &state.urls,
                p,
                None,
                None::<FavoritePodcastEpisode>,
                &server_url,
            )
        })
        .collect::<Vec<PodcastEpisodeDto>>();

    Ok(Json(res))
}

#[utoipa::path(
post,
path="/podcasts/all",
responses(
(status = 200, description = "Refreshes all podcasts")),
tag="podcasts"
)]
pub async fn refresh_all_podcasts(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
) -> Result<StatusCode, CustomError> {
    require_privileged::<CustomError>(requester.is_privileged_user()).map_err(map_podcast_error)?;

    let podcasts = state.podcasts.get_all_podcasts_raw()?;
    let bus = state.event_bus.clone();
    let ui = state.broadcaster.clone();
    let feeds = state.feeds.clone();
    thread::spawn(move || {
        for podcast in podcasts {
            let refresh_result = feeds.refresh(&podcast, &bus);
            if let Err(e) = refresh_result {
                tracing::error!("Error refreshing podcast: {e}");
            }
            ui.broadcast_podcast_refreshed(&podcast);
        }
    });
    Ok(StatusCode::OK)
}

#[utoipa::path(
post,
path="/podcasts/{id}/refresh",
responses(
(status = 200, description = "Refreshes a podcast episode")),
tag="podcasts"
)]
pub async fn download_podcast(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, CustomError> {
    require_privileged::<CustomError>(requester.is_privileged_user()).map_err(map_podcast_error)?;

    let (_podcast_uuid, podcast) = resolve_podcast(&state.podcasts, &id)?;
    let bus = state.event_bus.clone();
    let feeds = state.feeds.clone();
    thread::spawn(move || match feeds.refresh(&podcast, &bus) {
        Ok(_) => tracing::info!("Successfully refreshed podcast {}", podcast.name),
        Err(e) => tracing::error!("Error refreshing podcast {}: {e}", podcast.name),
    });

    Ok("Refreshing podcast")
}

#[utoipa::path(
put,
path="/podcasts/favored",
request_body=PodcastFavorUpdateModel,
responses(
(status = 200, description = "Updates favoring a podcast.", body=String)),
tag="podcasts"
)]
pub async fn favorite_podcast(
    State(state): State<AppState>,
    requester: Extension<Principal>,
    update_model: Json<PodcastFavorUpdateModel>,
) -> Result<StatusCode, CustomError> {
    let (podcast_uuid, _) = resolve_podcast(&state.podcasts, &update_model.id)?;
    state.podcasts.update_favor_podcast(
        &state.event_bus,
        podcast_uuid,
        update_model.favored,
        requester.id.into(),
    )?;
    Ok(StatusCode::OK)
}

#[utoipa::path(
put,
path="/podcasts/{id}/name",
request_body=PodcastUpdateNameRequest,
responses(
(status = 200, description = "Updates the name of a podcast.", body=String)),
tag="podcasts"
)]
pub async fn update_name_of_podcast(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    req: Json<PodcastUpdateNameRequest>,
) -> Result<StatusCode, CustomError> {
    require_admin::<CustomError>(requester.is_admin()).map_err(map_podcast_error)?;
    let (podcast_uuid, _found_podcast) = match resolve_podcast(&state.podcasts, &id) {
        Ok(p) => Ok(p),
        Err(..) => Err(CustomErrorInner::NotFound(Debug)),
    }?;

    state
        .podcasts
        .update_podcast_name(podcast_uuid, &req.name)?;

    Ok(StatusCode::OK)
}

#[utoipa::path(
get,
path="/podcasts/favored",
responses(
(status = 200, description = "Finds all favored podcasts.")),
tag="podcasts"
)]
pub async fn get_favored_podcasts(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Extension(api_key): Extension<FeedApiKey>,
    headers: HeaderMap,
) -> Result<Json<Vec<PodcastDto>>, CustomError> {
    let server_url =
        resolve_server_url_from_headers(&headers, state.environment.sub_directory.as_deref());
    let podcasts =
        state
            .podcasts
            .get_favored_podcasts(requester, api_key.as_deref(), &server_url)?;
    Ok(Json(podcasts))
}

#[utoipa::path(
put,
path="/podcasts/{id}/active",
responses(
(status = 200, description = "Updates the active state of a podcast. If inactive the podcast \
will not be refreshed automatically.")),
tag="podcasts"
)]
pub async fn update_active_podcast(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
) -> Result<StatusCode, CustomError> {
    require_privileged::<CustomError>(requester.is_privileged_user()).map_err(map_podcast_error)?;

    let (podcast_uuid, _) = resolve_podcast(&state.podcasts, &id)?;
    state.podcasts.update_active_podcast(podcast_uuid)?;
    Ok(StatusCode::OK)
}

/// Imports a single feed of an OPML file and reports the outcome to the UI.
async fn import_opml_feed(
    bus: std::sync::Arc<podfetch_events::EventBus>,
    ui: ChatServerHandle,
    feeds: std::sync::Arc<crate::feeds::FeedPipeline>,
    feed_url: String,
    added_by: Option<uuid::Uuid>,
) {
    let request = SubscribeRequest {
        feed_url,
        added_by,
        ..SubscribeRequest::default()
    };
    match crate::subscriptions::subscribe(bus, ui.clone(), feeds, request).await {
        Ok(podcast) => ui.broadcast_opml_added(&podcast),
        Err(error) => ui.broadcast_opml_error(error.to_string()),
    }
}

use crate::podcast::PodcastDto;
use crate::podcast::{map_podcast_to_dto, map_podcast_with_context_to_dto};
use crate::podcast_episode_dto::PodcastEpisodeDto;
use crate::rss::RSSAPiKey;
use crate::server::ChatServerHandle;
use podfetch_catalog::subscribe::SubscribeRequest;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::podcast_episode::EpisodeFormatDto;
use crate::podcast_settings::PodcastSetting;
use common_infrastructure::error::{
    CustomError, CustomErrorInner, ErrorSeverity, map_reqwest_error,
};
use common_infrastructure::rss::PodcastParsed;

#[utoipa::path(
delete,
path="/podcasts/{id}",
request_body=DeletePodcast,
responses(
(status = 200, description = "Deletes a podcast by id")),
tag="podcasts"
)]
pub async fn delete_podcast(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    Json(data): Json<DeletePodcast>,
) -> Result<StatusCode, CustomError> {
    require_privileged::<CustomError>(requester.is_privileged_user()).map_err(map_podcast_error)?;

    let (podcast_uuid, podcast) = resolve_podcast(&state.podcasts, &id)?;
    // Collect the file paths while the episodes still exist, but delete the
    // files only after the database rows: if a database step fails, the
    // podcast stays complete and the delete can simply be retried.
    let files = data
        .delete_files
        .then(|| FileService::collect_podcast_files(&state.episodes, &podcast));

    crate::podcast_removal::remove_podcast(&state, podcast_uuid)?;

    if let Some(files) = files {
        let directory = files.podcast.directory_name.clone();
        let environment = state.environment.clone();
        match tokio::task::spawn_blocking(move || {
            FileService::remove_podcast_files(&environment, &files)
        })
        .await
        {
            Ok(Ok(())) => {}
            // The podcast is gone; leftover files must not turn that into an
            // error the user can't act on (the podcast can't be deleted twice).
            Ok(Err(err)) => {
                tracing::error!(
                    "Podcast {podcast_uuid} deleted, but its files in {directory} could not be removed: {err}"
                );
            }
            Err(err) => {
                tracing::error!(
                    "Podcast {podcast_uuid} deleted, but removing its files in {directory} failed: {err}"
                );
            }
        }
    }
    Ok(StatusCode::OK)
}
use axum::response::Response;
use common_infrastructure::error::ErrorSeverity::Debug;

#[utoipa::path(
get,
path="/proxy/podcast",
responses(
(status = 200, description = "Proxies a podcast so people can stream podcasts from the remote \
server")),
tag="podcasts"
)]
pub(crate) async fn proxy_podcast(
    State(state): State<AppState>,
    Query(params): Query<ProxyPodcastParams>,
    OptionalQuery(api_key): OptionalQuery<RSSAPiKey>,
    req: axum::extract::Request,
) -> Result<http::response::Response<Body>, CustomError> {
    let mut req = req.map(|body| reqwest::Body::wrap_stream(body.into_data_stream()));
    let headers = req.headers_mut();

    let is_auth_enabled =
        is_env_var_present_and_true(BASIC_AUTH) || is_env_var_present_and_true(OIDC_AUTH);
    ensure_proxy_api_access::<CustomError, _>(
        is_auth_enabled,
        api_key.and_then(|q| q.api_key),
        |key| state.user_auth_service.is_api_key_valid(key),
    )
    .map_err(map_proxy_podcast_error)?;

    let episode = require_proxy_episode::<_, CustomError>(
        state
            .episodes
            .get_podcast_episode_by_id(&params.episode_id)?,
    )
    .map_err(map_proxy_podcast_error)?;
    sanitize_proxy_request_headers(headers);

    let cloned_headers = headers.clone();

    add_basic_auth_headers_conditionally(episode.url.clone(), headers);

    let invalid_url = |_| {
        CustomError::from(CustomErrorInner::BadRequest(
            format!("Episode has an invalid URL: {}", episode.url),
            ErrorSeverity::Warning,
        ))
    };
    // A YouTube episode's enclosure is its watch page; yt-dlp knows the
    // audio stream behind it.
    let upstream = if podfetch_media::youtube::is_youtube_episode(&episode.url) {
        let environment = state.environment.clone();
        let watch_url = episode.url.clone();
        tokio::task::spawn_blocking(move || {
            podfetch_media::youtube::stream_url(&environment, &watch_url)
        })
        .await
        .map_err(|_| CustomError::from(CustomErrorInner::Unknown(ErrorSeverity::Error)))??
    } else {
        episode.url.clone()
    };
    *req.uri_mut() = upstream.parse().map_err(invalid_url)?;
    let upstream_request = reqwest::Request::try_from(req).map_err(map_reqwest_error)?;

    let client = &state.proxy_http;
    let mut resp = client
        .execute(upstream_request)
        .await
        .map_err(map_reqwest_error)?;

    // Only reached when the redirect limit is exhausted; follow once more with
    // the original headers.
    if resp.status().is_redirection()
        && let Some(location) = resp.headers().get(reqwest::header::LOCATION)
        && let Ok(location) = location.to_str()
    {
        resp = client
            .get(location)
            .headers(cloned_headers)
            .send()
            .await
            .map_err(map_reqwest_error)?;
    }

    let status = resp.status();
    let headers = resp.headers().clone();
    let mut response = Response::new(Body::from_stream(resp.bytes_stream()));
    *response.status_mut() = status;
    *response.headers_mut() = headers;
    Ok(response)
}

#[utoipa::path(
get,
path="/proxy/podcast/apiKey/{apiKey}",
responses(
(status = 200, description = "Proxies a podcast (API key in path)")),
tag="podcasts"
)]
pub(crate) async fn proxy_podcast_with_path_api_key(
    State(state): State<AppState>,
    Path(api_key): Path<String>,
    Query(params): Query<ProxyPodcastParams>,
    req: axum::extract::Request,
) -> Result<http::response::Response<Body>, CustomError> {
    let api_key_query = OptionalQuery(Some(RSSAPiKey {
        api_key: Some(api_key),
    }));
    proxy_podcast(State(state), Query(params), api_key_query, req).await
}

#[utoipa::path(
    put,
    path="/podcasts/{id}/settings",
    responses(
(status = 200, description = "Updates the settings of a podcast by id", body=PodcastSetting)),
    tag="podcasts"
)]
pub async fn update_podcast_settings(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    Json(mut settings): Json<PodcastSetting>,
) -> Result<Json<PodcastSetting>, CustomError> {
    require_privileged::<CustomError>(requester.is_privileged_user()).map_err(map_podcast_error)?;
    let (podcast_uuid, _) = resolve_podcast(&state.podcasts, &id)?;
    settings.podcast_id = podcast_uuid.to_string();
    let updated_podcast = state
        .podcast_settings_service
        .update_settings(settings, &state.media)?;

    Ok(Json(updated_podcast))
}

#[utoipa::path(
    get,
    path="/podcasts/{id}/settings",
    responses(
(status = 200, description = "Gets the settings of a podcast by id", body=PodcastSetting)),
    tag="podcasts"
)]
pub async fn get_podcast_settings(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<PodcastSetting>, CustomError> {
    require_privileged::<CustomError>(requester.is_privileged_user()).map_err(map_podcast_error)?;
    let (podcast_uuid, _) = resolve_podcast(&state.podcasts, &id)?;
    let settings = state.podcast_settings_service.get_settings(podcast_uuid)?;

    match settings {
        None => Err(CustomErrorInner::NotFound(Debug).into()),
        Some(s) => Ok(Json(s)),
    }
}

#[utoipa::path(
    post,
    path="/podcasts/formatting",
    responses(
(status = 200, description = "Retrieve the podcast sample format")),
    tag="podcasts"
)]
pub async fn retrieve_podcast_sample_format(
    sample_string: Json<EpisodeFormatDto>,
) -> Result<Json<String>, CustomError> {
    let podcast = PodcastParsed {
        date: "2021-01-01".to_string(),
        summary: "A podcast about homelabing".to_string(),
        title: "The homelab podcast".to_string(),
        keywords: "computer, server, apps".to_string(),
        language: "en".to_string(),
        explicit: "false".to_string(),
    };
    let rules = NamingRules {
        replacement: Replacement::Remove,
        podcast_format: sample_string.0.content,
        episode_format: String::new(),
    };
    let result = podfetch_media::naming::podcast_directory_name(&rules, &podcast);

    match result {
        Ok(v) => Ok(Json(v)),
        Err(e) => Err(CustomErrorInner::BadRequest(e.to_string(), ErrorSeverity::Info).into()),
    }
}

pub fn get_podcast_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_filter))
        .routes(routes!(search_podcasts))
        .routes(routes!(find_podcast_by_id))
        .routes(routes!(find_all_podcasts))
        .routes(routes!(get_podcast_overview))
        .routes(routes!(find_podcast))
        .routes(routes!(add_podcast))
        .routes(routes!(add_podcast_by_feed))
        .routes(routes!(import_podcasts_from_opml))
        .routes(routes!(add_podcast_from_podindex))
        .routes(routes!(get_favored_podcasts))
        .routes(routes!(refresh_all_podcasts))
        .routes(routes!(download_podcast))
        .routes(routes!(favorite_podcast))
        .routes(routes!(update_active_podcast))
        .routes(routes!(delete_podcast))
        .routes(routes!(update_podcast_settings))
        .routes(routes!(get_podcast_settings))
        .routes(routes!(retrieve_podcast_sample_format))
        .routes(routes!(query_for_podcast))
        .routes(routes!(update_name_of_podcast))
        .routes(routes!(search_podcast_of_episode))
}

#[cfg(test)]
pub mod tests {
    use crate::app_state::AppState;
    use crate::controllers::podcast_controller::PodcastUpdateNameRequest;
    use crate::controllers::podcast_controller::find_podcast;
    use crate::podcast::{OpmlModel, PodcastAddModel, PodcastRSSAddModel, SearchType};
    use crate::podcast_episode::EpisodeFormatDto;
    use crate::podcast_settings::PodcastSetting;
    use crate::test_support::tests::handle_test_startup;
    use crate::test_utils::test_builder::user_test_builder::tests::UserTestDataBuilder;
    use axum::extract::{Path, State};
    use axum::http::HeaderMap;
    use axum::{Extension, Json};
    use common_infrastructure::error::CustomErrorInner;
    use podfetch_identity::api::Principal;
    use podfetch_identity::domain::user::User;
    use serde_json::json;
    use uuid::Uuid;

    fn unique_name(prefix: &str) -> String {
        format!("{prefix}-{}", Uuid::new_v4())
    }

    fn assert_client_error_status(status: u16) {
        assert!(
            (400..500).contains(&status),
            "expected 4xx status, got {status}"
        );
    }

    fn non_privileged_user() -> User {
        UserTestDataBuilder::new().build()
    }

    fn app_state() -> AppState {
        crate::test_support::tests::app_state()
    }

    #[tokio::test]
    async fn test_retrieve_podcast_sample_format() {
        let ts_server = handle_test_startup().await;
        let resp = ts_server
            .test_server
            .post("/api/v1/podcasts/formatting")
            .json(&EpisodeFormatDto {
                content: "test".to_string(),
            })
            .await;
        assert_eq!(resp.status_code(), 200);
        assert_eq!(resp.json::<String>(), "test");
    }

    #[tokio::test]
    async fn test_retrieve_podcast_sample_format_with_podcast_title() {
        let ts_server = handle_test_startup().await;
        let resp = ts_server
            .test_server
            .post("/api/v1/podcasts/formatting")
            .json(&EpisodeFormatDto {
                content: "{podcastTitle}".to_string(),
            })
            .await;
        assert_eq!(resp.status_code(), 200);
        assert_eq!(resp.json::<String>(), "The homelab podcast");
    }

    #[tokio::test]
    async fn test_change_name_of_podcast() {
        let ts_server = handle_test_startup().await;
        let collection_name = unique_name("collection");
        let podcast_name = unique_name("The homelab podcast");
        let directory_name = unique_name("test123");
        let saved_podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &collection_name,
                &podcast_name,
                "https://example.com/feed",
                "https://example.com/image\
                                         .jpg",
                &directory_name,
            )
            .unwrap();
        let resp = ts_server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/name", saved_podcast.id))
            .json(&PodcastUpdateNameRequest {
                name: "New Podcast Name".to_string(),
            })
            .await;
        assert_eq!(resp.status_code(), 200);
        assert_eq!(
            crate::test_support::tests::app_state()
                .podcasts
                .get_podcast(Uuid::parse_str(&saved_podcast.id).unwrap())
                .unwrap()
                .name,
            "New Podcast Name"
        );
    }

    #[tokio::test]
    async fn test_retrieve_podcast_sample_format_with_podcast_description() {
        let ts_server = handle_test_startup().await;
        let resp = ts_server
            .test_server
            .post("/api/v1/podcasts/formatting")
            .json(&EpisodeFormatDto {
                content: "{podcastDescription}".to_string(),
            })
            .await;
        assert_eq!(resp.status_code(), 200);
        assert_eq!(resp.json::<String>(), "A podcast about homelabing");
    }

    #[tokio::test]
    async fn test_retrieve_podcast_sample_format_with_podcast_title_date() {
        let ts_server = handle_test_startup().await;
        let resp = ts_server
            .test_server
            .post("/api/v1/podcasts/formatting")
            .json(&EpisodeFormatDto {
                content: "{podcastDescription}-{date}".to_string(),
            })
            .await;
        assert_eq!(resp.status_code(), 200);
        assert_eq!(
            resp.json::<String>(),
            "A podcast about homelabing-2021-01-01"
        );
    }

    #[tokio::test]
    async fn test_proxy_podcast_without_api_key_does_not_fail_deserialization() {
        let ts_server = handle_test_startup().await;
        let resp = ts_server
            .test_server
            .get("/proxy/podcast?episodeId=does-not-exist&apiKey=test-api-key")
            .await;
        assert_eq!(resp.status_code(), 404);
    }

    #[tokio::test]
    async fn test_update_name_of_podcast_with_unknown_id_returns_not_found() {
        let ts_server = handle_test_startup().await;

        let resp = ts_server
            .test_server
            .put("/api/v1/podcasts/999999/name")
            .json(&PodcastUpdateNameRequest {
                name: unique_name("Unknown Podcast Rename"),
            })
            .await;

        assert_eq!(resp.status_code(), 404);
    }

    #[tokio::test]
    async fn test_update_name_of_podcast_rejects_invalid_payload() {
        let ts_server = handle_test_startup().await;
        let saved_podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("invalid-payload-collection"),
                &unique_name("Invalid Payload Podcast"),
                "https://example.com/invalid-payload-feed.xml",
                "https://example.com/invalid-payload-image.jpg",
                &unique_name("invalid-payload-id"),
            )
            .unwrap();

        let resp = ts_server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/name", saved_podcast.id))
            .json(&json!({
                "otherField": "missing-name"
            }))
            .await;

        assert_client_error_status(resp.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_update_name_of_podcast_noop_with_same_name() {
        let ts_server = handle_test_startup().await;
        let original_name = unique_name("Noop Rename Podcast");
        let saved_podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("noop-collection"),
                &original_name,
                "https://example.com/noop-rename-feed.xml",
                "https://example.com/noop-rename-image.jpg",
                &unique_name("noop-rename-id"),
            )
            .unwrap();

        let resp = ts_server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/name", saved_podcast.id))
            .json(&PodcastUpdateNameRequest {
                name: original_name.clone(),
            })
            .await;
        assert_eq!(resp.status_code(), 200);

        let persisted = crate::test_support::tests::app_state()
            .podcasts
            .get_podcast(Uuid::parse_str(&saved_podcast.id).unwrap())
            .unwrap();
        assert_eq!(persisted.name, original_name);
    }

    #[tokio::test]
    async fn test_update_name_of_podcast_returns_forbidden_for_non_admin() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let non_admin = UserTestDataBuilder::new().build();
        let saved_podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("forbidden-collection"),
                &unique_name("Forbidden Rename Podcast"),
                "https://example.com/forbidden-rename-feed.xml",
                "https://example.com/forbidden-rename-image.jpg",
                &unique_name("forbidden-rename-id"),
            )
            .unwrap();

        let result = super::update_name_of_podcast(
            State(crate::test_support::tests::app_state()),
            Path(saved_podcast.id),
            Extension(Principal::from(&non_admin)),
            Json(PodcastUpdateNameRequest {
                name: unique_name("Should Not Update"),
            }),
        )
        .await;

        match result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden error"),
        }
    }

    #[tokio::test]
    async fn test_get_podcast_settings_returns_not_found_when_missing() {
        let ts_server = handle_test_startup().await;
        let saved_podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("settings-missing-collection"),
                &unique_name("Settings Missing Podcast"),
                "https://example.com/settings-missing-feed.xml",
                "https://example.com/settings-missing-image.jpg",
                &unique_name("settings-missing-id"),
            )
            .unwrap();

        let resp = ts_server
            .test_server
            .get(&format!("/api/v1/podcasts/{}/settings", saved_podcast.id))
            .await;

        assert_eq!(resp.status_code(), 404);
    }

    #[tokio::test]
    async fn test_update_and_get_podcast_settings_happy_path() {
        let ts_server = handle_test_startup().await;
        let saved_podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("settings-happy-collection"),
                &unique_name("Settings Happy Podcast"),
                "https://example.com/settings-happy-feed.xml",
                "https://example.com/settings-happy-image.jpg",
                &unique_name("settings-happy-id"),
            )
            .unwrap();

        let update_payload = PodcastSetting {
            podcast_id: saved_podcast.id.clone(),
            episode_numbering: true,
            auto_download: true,
            auto_update: false,
            auto_cleanup: false,
            auto_cleanup_days: 30,
            replace_invalid_characters: true,
            use_existing_filename: true,
            replacement_strategy: "replace-with-dash".to_string(),
            episode_format: "{episodeTitle}".to_string(),
            podcast_format: "{podcastTitle}".to_string(),
            direct_paths: false,
            activated: true,
            podcast_prefill: 10,
            use_one_cover_for_all_episodes: false,
            nfo_format: "off".to_string(),
            cover_filename: "cover".to_string(),
            auto_transcribe: false,
            download_quality: "video-720".to_string(),
            polling_interval: Some(15),
            first_episode_number: Some(1),
            min_duration_seconds: None,
            max_duration_seconds: None,
        };

        let update_resp = ts_server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/settings", saved_podcast.id))
            .json(&update_payload)
            .await;
        assert_eq!(update_resp.status_code(), 200);

        let get_resp = ts_server
            .test_server
            .get(&format!("/api/v1/podcasts/{}/settings", saved_podcast.id))
            .await;
        assert_eq!(get_resp.status_code(), 200);
        let persisted = get_resp.json::<PodcastSetting>();
        assert_eq!(persisted.podcast_id, saved_podcast.id);
        assert!(persisted.episode_numbering);
        assert!(persisted.auto_download);
        assert_eq!(persisted.replacement_strategy, "replace-with-dash");
        assert_eq!(persisted.polling_interval, Some(15));
        assert_eq!(persisted.first_episode_number, Some(1));
        assert_eq!(persisted.download_quality, "video-720");

        // Back to the instance-wide interval.
        let standard = PodcastSetting {
            polling_interval: None,
            ..update_payload
        };
        let reset = ts_server
            .test_server
            .put(&format!("/api/v1/podcasts/{}/settings", saved_podcast.id))
            .json(&standard)
            .await;
        assert_eq!(reset.status_code(), 200);
        let persisted = ts_server
            .test_server
            .get(&format!("/api/v1/podcasts/{}/settings", saved_podcast.id))
            .await
            .json::<PodcastSetting>();
        assert_eq!(persisted.polling_interval, None);
    }

    #[tokio::test]
    async fn test_podcast_endpoints_return_client_error_for_wrong_http_methods() {
        let ts_server = handle_test_startup().await;
        let saved_podcast = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                &unique_name("method-mismatch-collection"),
                &unique_name("Method Mismatch Podcast"),
                "https://example.com/method-mismatch-feed.xml",
                "https://example.com/method-mismatch-image.jpg",
                &unique_name("method-mismatch-id"),
            )
            .unwrap();

        let post_on_name = ts_server
            .test_server
            .post(&format!("/api/v1/podcasts/{}/name", saved_podcast.id))
            .json(&json!({ "name": "noop" }))
            .await;
        assert_client_error_status(post_on_name.status_code().as_u16());

        let post_on_settings = ts_server
            .test_server
            .post(&format!("/api/v1/podcasts/{}/settings", saved_podcast.id))
            .json(&PodcastSetting::default())
            .await;
        assert_client_error_status(post_on_settings.status_code().as_u16());

        let get_on_formatting = ts_server
            .test_server
            .get("/api/v1/podcasts/formatting")
            .await;
        assert_client_error_status(get_on_formatting.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_podcast_endpoints_reject_non_numeric_path_ids() {
        let ts_server = handle_test_startup().await;

        let update_name_response = ts_server
            .test_server
            .put("/api/v1/podcasts/not-a-number/name")
            .json(&json!({ "name": "invalid" }))
            .await;
        assert_client_error_status(update_name_response.status_code().as_u16());

        let get_settings_response = ts_server
            .test_server
            .get("/api/v1/podcasts/not-a-number/settings")
            .await;
        assert_client_error_status(get_settings_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_find_podcast_invalid_search_type_returns_bad_request() {
        let ts_server = handle_test_startup().await;

        let response = ts_server
            .test_server
            .get("/api/v1/podcasts/99/rust/search")
            .await;
        assert_eq!(response.status_code(), 400);
    }

    #[tokio::test]
    async fn test_non_privileged_user_is_forbidden_for_admin_podcast_handlers() {
        let _server = crate::test_support::tests::handle_test_startup().await;
        let non_privileged = non_privileged_user();

        let add_itunes_result = super::add_podcast(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&non_privileged.clone())),
            HeaderMap::new(),
            Json(PodcastAddModel {
                track_id: 12345,
                user_id: 0,
            }),
        )
        .await;
        match add_itunes_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for add_podcast"),
        }

        let add_feed_result = super::add_podcast_by_feed(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&non_privileged.clone())),
            HeaderMap::new(),
            Json(PodcastRSSAddModel {
                rss_feed_url: "https://example.com/feed.xml".to_string(),
            }),
        )
        .await;
        match add_feed_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for add_podcast_by_feed"),
        }

        let import_result = super::import_podcasts_from_opml(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&non_privileged.clone())),
            Json(OpmlModel {
                content: "<opml version=\"2.0\"><head><title>Test</title></head><body><outline text=\"feed\" xmlUrl=\"https://example.com/feed.xml\" /></body></opml>".to_string(),
            }),
        )
        .await;
        match import_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for import_podcasts_from_opml"),
        }

        let find_result = find_podcast(
            State(crate::test_support::tests::app_state()),
            Path((SearchType::ITunes as i32, "rust".to_string())),
            Extension(Principal::from(&non_privileged.clone())),
        )
        .await;
        match find_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for find_podcast"),
        }

        let add_podindex_result = super::add_podcast_from_podindex(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&non_privileged.clone())),
            Json(PodcastAddModel {
                track_id: 321,
                user_id: 0,
            }),
        )
        .await;
        match add_podindex_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for add_podcast_from_podindex"),
        }

        let refresh_all_result = super::refresh_all_podcasts(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&non_privileged.clone())),
        )
        .await;
        match refresh_all_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for refresh_all_podcasts"),
        }

        let download_result = super::download_podcast(
            State(crate::test_support::tests::app_state()),
            Extension(Principal::from(&non_privileged.clone())),
            Path("1".to_string()),
        )
        .await;
        match download_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for download_podcast"),
        }

        let update_active_result = super::update_active_podcast(
            State(crate::test_support::tests::app_state()),
            Path("1".to_string()),
            Extension(Principal::from(&non_privileged.clone())),
        )
        .await;
        match update_active_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for update_active_podcast"),
        }

        let delete_podcast_result = super::delete_podcast(
            State(app_state()),
            Path("1".to_string()),
            Extension(Principal::from(&non_privileged.clone())),
            Json(super::DeletePodcast {
                delete_files: false,
            }),
        )
        .await;
        match delete_podcast_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for delete_podcast"),
        }

        let update_settings_result = super::update_podcast_settings(
            State(app_state()),
            Path("1".to_string()),
            Extension(Principal::from(&non_privileged.clone())),
            Json(PodcastSetting::default()),
        )
        .await;
        match update_settings_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for update_podcast_settings"),
        }

        let get_settings_result = super::get_podcast_settings(
            State(app_state()),
            Path("1".to_string()),
            Extension(Principal::from(&non_privileged)),
        )
        .await;
        match get_settings_result {
            Err(err) => assert!(matches!(err.inner, CustomErrorInner::Forbidden(_))),
            Ok(_) => panic!("expected forbidden for get_podcast_settings"),
        }
    }

    #[tokio::test]
    async fn test_podcast_endpoints_return_not_found_for_invalid_paths() {
        let ts_server = handle_test_startup().await;

        let wrong_route_response = ts_server
            .test_server
            .get("/api/v1/podcasts/does-not-exist/unknown")
            .await;
        assert_eq!(wrong_route_response.status_code(), 404);

        let trailing_slash_response = ts_server
            .test_server
            .get("/api/v1/podcasts/formatting/")
            .await;
        assert_client_error_status(trailing_slash_response.status_code().as_u16());
    }

    #[tokio::test]
    async fn test_podcast_endpoints_reject_invalid_payloads() {
        let ts_server = handle_test_startup().await;

        let favorite_invalid_response = ts_server
            .test_server
            .put("/api/v1/podcasts/favored")
            .json(&json!({
                "id": "not-a-number",
                "favored": "yes"
            }))
            .await;
        assert_client_error_status(favorite_invalid_response.status_code().as_u16());

        let delete_invalid_response = ts_server
            .test_server
            .delete("/api/v1/podcasts/1")
            .json(&json!({
                "otherField": true
            }))
            .await;
        assert_client_error_status(delete_invalid_response.status_code().as_u16());
    }

    // ── Path-based API key proxy tests ──────────────────────────────────

    fn create_api_key_user() -> String {
        let state = crate::test_support::tests::app_state();
        let mut user = UserTestDataBuilder::new().build();
        user.username = format!("proxy-test-user-{}", Uuid::new_v4());
        let api_key = format!("proxy-test-key-{}", Uuid::new_v4());
        user.api_key = Some(api_key.clone());
        let _created = state.user_admin_service.create_user(user).unwrap();
        api_key
    }

    #[tokio::test]
    async fn test_proxy_podcast_with_path_api_key_returns_not_found_for_unknown_episode() {
        let ts_server = handle_test_startup().await;
        let api_key = create_api_key_user();

        let resp = ts_server
            .test_server
            .get(&format!(
                "/proxy/podcast/apiKey/{api_key}?episodeId=does-not-exist"
            ))
            .await;
        assert_eq!(resp.status_code(), 404);
    }

    #[tokio::test]
    async fn test_proxy_podcast_with_path_api_key_rejects_invalid_key() {
        let ts_server = handle_test_startup().await;

        let resp = ts_server
            .test_server
            .get("/proxy/podcast/apiKey/invalid-key?episodeId=does-not-exist")
            .await;
        assert_eq!(resp.status_code(), 403);
    }
}
