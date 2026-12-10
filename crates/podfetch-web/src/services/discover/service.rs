use crate::podcast::{Feed, PodindexResponse};
use crate::services::discover::categories::{
    CategoryMapping, all_category_names, name_to_itunes_genre, names_to_podindex_ids,
};
use crate::services::discover::itunes_charts::{ItunesChartEntry, ItunesChartsService};
use crate::services::podcast::service::PodcastService;
use common_infrastructure::error::CustomError;
use podfetch_catalog::domain::podcast::PodcastRepository;
use podfetch_catalog::persistence::podcast::DieselPodcastRepository;
use podfetch_identity::api::Principal;
use podfetch_library::domain::favorite::FavoriteRepository;
use podfetch_library::persistence::favorite::DieselFavoriteRepository;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use utoipa::ToSchema;

#[derive(Debug, Serialize, Deserialize, Clone, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CategoryDto {
    pub name: String,
    pub itunes_genre_id: u32,
    pub podindex_id: u32,
}

impl From<&CategoryMapping> for CategoryDto {
    fn from(value: &CategoryMapping) -> Self {
        Self {
            name: value.name.to_string(),
            itunes_genre_id: value.itunes_genre_id,
            podindex_id: value.podindex_id,
        }
    }
}

pub struct DiscoverService;

impl DiscoverService {
    pub async fn trending(
        http: &reqwest::Client,
        environment: &common_infrastructure::config::EnvironmentService,
        categories: &[u32],
        language: Option<&str>,
        limit: u32,
    ) -> Result<PodindexResponse, CustomError> {
        let max = limit.clamp(1, 100);
        PodcastService::trending_on_podindex(http, environment, categories, language, max).await
    }

    pub async fn charts(
        http: &reqwest::Client,
        country: &str,
        genre: Option<u32>,
        limit: u32,
    ) -> Result<Vec<ItunesChartEntry>, CustomError> {
        ItunesChartsService::top_podcasts(http, country, genre, limit).await
    }

    pub fn categories() -> Vec<CategoryDto> {
        crate::services::discover::categories::CATEGORY_MAP
            .iter()
            .map(CategoryDto::from)
            .collect()
    }

    pub fn category_name_to_itunes_genre(name: &str) -> Option<u32> {
        name_to_itunes_genre(name)
    }

    pub fn all_category_names() -> Vec<&'static str> {
        all_category_names()
    }

    /// Produce a "for you" trending feed from Podcast Index, based on the
    /// categories of the library (see [`library_categories`]) and the user's
    /// preferred language, without the podcasts that are already in it.
    pub async fn for_you(
        http: &reqwest::Client,
        environment: &common_infrastructure::config::EnvironmentService,
        database: &common_infrastructure::db::Database,
        user: &Principal,
        language: Option<&str>,
        limit: u32,
    ) -> Result<Vec<Feed>, CustomError> {
        let library = Library::load(database, user)?;
        let names: Vec<&str> = library.top_categories(3).collect();
        let top_cats = names_to_podindex_ids(&names);

        let max = limit.clamp(1, 100);
        let over_fetch = (max * 2).min(200);
        let trending = PodcastService::trending_on_podindex(
            http,
            environment,
            &top_cats,
            language,
            over_fetch,
        )
        .await?;

        Ok(trending
            .feeds
            .into_iter()
            .filter(|f| {
                f.url
                    .as_deref()
                    .is_none_or(|u| !library.feed_urls.contains(u))
            })
            .take(max as usize)
            .collect())
    }

    /// Suggestions that need no Podcast Index key: Apple's top charts of the
    /// country in the genres the library has most, without the podcasts that
    /// are already in it.
    pub async fn suggestions(
        http: &reqwest::Client,
        database: &common_infrastructure::db::Database,
        user: &Principal,
        country: &str,
        limit: u32,
    ) -> Result<Vec<ItunesChartEntry>, CustomError> {
        let library = Library::load(database, user)?;
        let mut genres: Vec<u32> = Vec::new();
        for name in library.top_categories(5) {
            if let Some(genre) = name_to_itunes_genre(name)
                && !genres.contains(&genre)
            {
                genres.push(genre);
            }
        }
        genres.truncate(3);

        let max = limit.clamp(1, 100);
        let charts: Vec<Vec<ItunesChartEntry>> = if genres.is_empty() {
            vec![ItunesChartsService::top_podcasts(http, country, None, max * 2).await?]
        } else {
            let requests = genres
                .iter()
                .map(|genre| ItunesChartsService::top_podcasts(http, country, Some(*genre), max));
            let results = futures::future::join_all(requests).await;
            if results.iter().all(Result::is_err) {
                return Err(results
                    .into_iter()
                    .find_map(Result::err)
                    .expect("not empty"));
            }
            results.into_iter().filter_map(Result::ok).collect()
        };
        Ok(interleave_without(charts, &library.names, max as usize))
    }
}

/// What the library holds, as far as suggestions care.
struct Library {
    /// Category names with how often they occur; favorites count twice.
    categories: Vec<(String, usize)>,
    feed_urls: HashSet<String>,
    /// Podcast names in lower case, to recognise chart entries (which carry
    /// no feed URL) that are already in the library.
    names: HashSet<String>,
}

impl Library {
    fn load(
        database: &common_infrastructure::db::Database,
        user: &Principal,
    ) -> Result<Self, CustomError> {
        let favorites: HashSet<_> = DieselFavoriteRepository::new(database.clone())
            .find_favored_by_user_id(user.id.into())
            .map_err(CustomError::from)?
            .into_iter()
            .map(|favorite| favorite.podcast_id)
            .collect();
        let podcasts = DieselPodcastRepository::new(database.clone())
            .find_all()
            .map_err(CustomError::from)?;

        let categories = library_categories(podcasts.iter().map(|p| {
            (
                p.keywords.as_deref().unwrap_or_default(),
                favorites.contains(&p.id),
            )
        }));
        Ok(Self {
            categories,
            feed_urls: podcasts.iter().map(|p| p.rssfeed.clone()).collect(),
            names: podcasts
                .iter()
                .map(|p| p.name.trim().to_lowercase())
                .collect(),
        })
    }

    fn top_categories(&self, n: usize) -> impl Iterator<Item = &str> {
        self.categories
            .iter()
            .take(n)
            .map(|(name, _)| name.as_str())
    }
}

/// Counts the categories (comma separated feed keywords) of the library's
/// podcasts, most frequent first; a favorite podcast counts twice. Ties are
/// sorted by name so the result is stable.
fn library_categories<'a>(podcasts: impl Iterator<Item = (&'a str, bool)>) -> Vec<(String, usize)> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for (keywords, favored) in podcasts {
        let weight = if favored { 2 } else { 1 };
        let mut seen = HashSet::new();
        for name in keywords
            .split(',')
            .map(str::trim)
            .filter(|name| !name.is_empty())
        {
            if seen.insert(name) {
                *counts.entry(name.to_string()).or_default() += weight;
            }
        }
    }
    let mut sorted: Vec<(String, usize)> = counts.into_iter().collect();
    sorted.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    sorted
}

/// Takes the charts in turns (first of each, then second of each, …), skips
/// duplicates and podcasts already in the library, and stops at `limit`.
fn interleave_without(
    charts: Vec<Vec<ItunesChartEntry>>,
    library_names: &HashSet<String>,
    limit: usize,
) -> Vec<ItunesChartEntry> {
    let mut iterators: Vec<_> = charts.into_iter().map(Vec::into_iter).collect();
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    while result.len() < limit {
        let mut any = false;
        for chart in &mut iterators {
            let Some(entry) = chart.next() else { continue };
            any = true;
            if result.len() < limit
                && !library_names.contains(&entry.name.trim().to_lowercase())
                && seen.insert(entry.id.clone())
            {
                result.push(entry);
            }
        }
        if !any {
            break;
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, name: &str) -> ItunesChartEntry {
        ItunesChartEntry {
            id: id.into(),
            name: name.into(),
            artist: None,
            image: None,
            feed_url: None,
            genre: None,
            release_date: None,
        }
    }

    fn ids(entries: &[ItunesChartEntry]) -> Vec<&str> {
        entries.iter().map(|e| e.id.as_str()).collect()
    }

    #[test]
    fn categories_are_counted_with_favorites_twice() {
        let categories = library_categories(
            [
                ("Technology", false),
                ("Technology,News", false),
                ("Science, Society & Culture", true),
                ("Science,Science", false),
                ("", false),
            ]
            .into_iter(),
        );
        let expected: Vec<(String, usize)> = [
            ("Science", 3),
            ("Society & Culture", 2),
            ("Technology", 2),
            ("News", 1),
        ]
        .into_iter()
        .map(|(name, count)| (name.to_string(), count))
        .collect();
        assert_eq!(categories, expected);
    }

    #[test]
    fn charts_are_taken_in_turns_without_duplicates_or_known_podcasts() {
        let technology = vec![
            entry("1", "Syntax"),
            entry("2", "Hard Fork"),
            entry("3", "Acquired"),
        ];
        let science = vec![
            entry("10", "Radiolab"),
            entry("2", "Hard Fork"),
            entry("11", "Science Vs"),
        ];
        let library: HashSet<String> = ["syntax".to_string()].into();

        let merged = interleave_without(vec![technology, science], &library, 10);

        assert_eq!(ids(&merged), vec!["10", "2", "3", "11"]);
    }

    #[test]
    fn interleaving_stops_at_the_limit() {
        let a = vec![entry("1", "A"), entry("2", "B")];
        let b = vec![entry("3", "C"), entry("4", "D")];
        assert_eq!(
            ids(&interleave_without(vec![a, b], &HashSet::new(), 3)),
            vec!["1", "3", "2"]
        );
        assert!(interleave_without(vec![], &HashSet::new(), 3).is_empty());
    }

    #[test]
    fn categories_dto_is_populated() {
        let cats = DiscoverService::categories();
        assert!(cats.len() > 20);
        assert!(cats.iter().any(|c| c.name == "News"));
    }
}
