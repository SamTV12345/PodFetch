use crate::app_state::AppState;
use crate::podcast::{Feed, PodindexResponse};
use crate::services::discover::itunes_charts::ItunesChartEntry;
use crate::services::discover::service::{CategoryDto, DiscoverService};
use axum::extract::Query;
use axum::extract::State;
use axum::{Extension, Json};
use common_infrastructure::error::CustomError;
use podfetch_identity::api::Principal;
use serde::Deserialize;
use utoipa::IntoParams;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

#[derive(Debug, Deserialize, IntoParams)]
#[serde(rename_all = "camelCase")]
pub struct TrendingQuery {
    /// Comma-separated list of Podcastindex category IDs to narrow the
    /// trending list. Omit to get globally trending podcasts.
    pub cat: Option<String>,
    /// Optional ISO language code ("de", "en"). Filter trending by language.
    pub lang: Option<String>,
    /// How many results to return, capped at 50.
    pub limit: Option<u32>,
}

#[derive(Debug, Deserialize, IntoParams)]
#[serde(rename_all = "camelCase")]
pub struct ChartsQuery {
    /// ISO-3166-1 alpha-2 country code, e.g. "de", "us".
    pub country: String,
    /// iTunes genre ID. Omit for the overall country top-chart.
    pub genre: Option<u32>,
    /// How many results to return (capped at 200 by iTunes).
    pub limit: Option<u32>,
}

#[derive(Debug, Deserialize, IntoParams)]
#[serde(rename_all = "camelCase")]
pub struct ForYouQuery {
    pub limit: Option<u32>,
}

#[derive(Debug, Deserialize, IntoParams)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionsQuery {
    /// ISO-3166-1 alpha-2 country code of the charts, e.g. "de", "us".
    pub country: String,
    pub limit: Option<u32>,
}

#[utoipa::path(
    get,
    path = "/discover/trending",
    params(TrendingQuery),
    responses((status = 200, description = "Globally or filtered trending podcasts", body = PodindexResponse)),
    tag = "discover"
)]
pub async fn get_trending(
    State(state): State<AppState>,
    Query(query): Query<TrendingQuery>,
) -> Result<Json<PodindexResponse>, CustomError> {
    let limit = query.limit.unwrap_or(50);
    let cats = parse_category_ids(query.cat.as_deref());
    let lang = query.lang.as_deref().filter(|s| !s.is_empty());
    let response =
        DiscoverService::trending(&state.http, &state.environment, &cats, lang, limit).await?;
    Ok(Json(response))
}

#[utoipa::path(
    get,
    path = "/discover/charts",
    params(ChartsQuery),
    responses((status = 200, description = "iTunes country top-podcasts chart", body = Vec<ItunesChartEntry>)),
    tag = "discover"
)]
pub async fn get_charts(
    State(state): State<AppState>,
    Query(query): Query<ChartsQuery>,
) -> Result<Json<Vec<ItunesChartEntry>>, CustomError> {
    let limit = query.limit.unwrap_or(100);
    let entries = DiscoverService::charts(&state.http, &query.country, query.genre, limit).await?;
    Ok(Json(entries))
}

#[utoipa::path(
    get,
    path = "/discover/categories",
    responses((status = 200, description = "Known podcast categories and their iTunes/Podcastindex IDs", body = Vec<CategoryDto>)),
    tag = "discover"
)]
pub async fn get_categories() -> Json<Vec<CategoryDto>> {
    Json(DiscoverService::categories())
}

#[utoipa::path(
    get,
    path = "/discover/for-you",
    params(ForYouQuery),
    responses((status = 200, description = "Trending feeds matching the user's subscribed categories", body = Vec<Feed>)),
    tag = "discover"
)]
pub async fn get_for_you(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Query(query): Query<ForYouQuery>,
) -> Result<Json<Vec<Feed>>, CustomError> {
    let limit = query.limit.unwrap_or(50);
    let language = state.identity.language(requester.id)?;
    let feeds = DiscoverService::for_you(
        &state.http,
        &state.environment,
        &state.database,
        &requester,
        language.as_deref(),
        limit,
    )
    .await?;
    Ok(Json(feeds))
}

#[utoipa::path(
    get,
    path = "/discover/suggestions",
    params(SuggestionsQuery),
    responses((status = 200, description = "Apple chart podcasts in the genres of the library, without the podcasts already in it. Needs no Podcast Index key.", body = Vec<ItunesChartEntry>)),
    tag = "discover"
)]
pub async fn get_suggestions(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Query(query): Query<SuggestionsQuery>,
) -> Result<Json<Vec<ItunesChartEntry>>, CustomError> {
    let limit = query.limit.unwrap_or(50);
    let entries = DiscoverService::suggestions(
        &state.http,
        &state.database,
        &requester,
        &query.country,
        limit,
    )
    .await?;
    Ok(Json(entries))
}

fn parse_category_ids(input: Option<&str>) -> Vec<u32> {
    input.map_or_default(|s| {
        s.split(',')
            .filter_map(|part| part.trim().parse::<u32>().ok())
            .collect()
    })
}

pub fn get_discover_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_trending))
        .routes(routes!(get_charts))
        .routes(routes!(get_categories))
        .routes(routes!(get_for_you))
        .routes(routes!(get_suggestions))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_comma_separated_category_ids() {
        assert_eq!(parse_category_ids(Some("55,9, 102")), vec![55, 9, 102]);
        assert_eq!(parse_category_ids(Some("not,a,number")), Vec::<u32>::new());
        assert_eq!(parse_category_ids(None), Vec::<u32>::new());
    }
}
