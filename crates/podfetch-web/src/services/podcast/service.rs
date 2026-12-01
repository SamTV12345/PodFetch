use crate::episodes::PodcastEpisodeEntity as PodcastEpisode;
use podfetch_catalog::persistence::podcast::PodcastEntity as Podcast;
use podfetch_identity::api::Principal;

use crate::podcast::map_podcast_with_context_to_dto;
use crate::podcast::{ItunesWrapper, PodcastDto, PodindexResponse};
use common_infrastructure::error::ErrorSeverity::Error;
use common_infrastructure::error::{
    CustomError, CustomErrorInner, ErrorSeverity, map_reqwest_error,
};
use common_infrastructure::runtime::{ENVIRONMENT_SERVICE, ITUNES_URL};
use podfetch_catalog::domain::ordering::{OrderCriteria, OrderOption};
use podfetch_catalog::domain::podcast::{NewPodcast, PodcastQuery, PodcastRepository};
use podfetch_catalog::persistence::podcast::DieselPodcastRepository;
use podfetch_events::EventBus;
use podfetch_library::domain::favorite::FavoriteRepository;
use podfetch_library::persistence::favorite::DieselFavoriteRepository;
use podfetch_persistence::db::database;
use std::collections::HashMap;
use uuid::Uuid;

/// The podcasts as the web layer works with them: the catalog's podcasts
/// with the library's favorites.
pub struct PodcastService {
    podcast_repo: DieselPodcastRepository,
    favorite_repo: DieselFavoriteRepository,
    tags: podfetch_library::services::tag::TagService,
}

/// The podcast service for code without injected dependencies.
///
/// Transitional (step 7): goes once every caller gets the service passed.
pub fn podcasts() -> PodcastService {
    PodcastService::new(database())
}

impl PodcastService {
    pub fn new(database: common_infrastructure::db::Database) -> Self {
        Self {
            podcast_repo: DieselPodcastRepository::new(database.clone()),
            favorite_repo: DieselFavoriteRepository::new(database.clone()),
            tags: podfetch_library::services::tag::TagService::new(std::sync::Arc::new(
                podfetch_library::persistence::TagRepositoryImpl::new(database),
            )),
        }
    }

    pub async fn find_podcast(http: &reqwest::Client, podcast: &str) -> ItunesWrapper {
        let query = vec![("term", podcast), ("entity", "podcast")];
        let result = async {
            http.get(ITUNES_URL)
                .query(&query)
                .send()
                .await?
                .json::<ItunesWrapper>()
                .await
        }
        .await;

        result.unwrap_or_else(|e| {
            tracing::error!("Error searching for podcast on iTunes: {e}");
            ItunesWrapper::default()
        })
    }

    pub async fn find_podcast_on_podindex(
        http: &reqwest::Client,
        podcast: &str,
    ) -> Result<PodindexResponse, CustomError> {
        let headers = podfetch_catalog::subscribe::podindex_headers(&ENVIRONMENT_SERVICE);

        let query = vec![("q", podcast)];

        let result = http
            .get("https://api.podcastindex.org/api/1.0/search/byterm")
            .query(&query)
            .headers(headers)
            .send()
            .await
            .map_err(map_reqwest_error)?;

        tracing::info!("Found podcast: {}", result.url());

        let status = result.status();
        let possible_json = result.text().await.map_err(map_reqwest_error)?;

        if status.is_client_error() || status.is_server_error() {
            tracing::error!("Error searching for podcast: {possible_json}");
            Err(CustomErrorInner::BadRequest(possible_json, Error).into())
        } else {
            serde_json::from_str(&possible_json).map_err(|e| {
                tracing::error!("Unexpected podindex search response: {e}");
                CustomErrorInner::BadRequest("Unexpected response from podindex".to_owned(), Error)
                    .into()
            })
        }
    }

    /// Hit Podcastindex `/podcasts/trending`. Passing empty slices / None for
    /// filters yields globally trending podcasts.
    pub async fn trending_on_podindex(
        http: &reqwest::Client,
        categories: &[u32],
        language: Option<&str>,
        max: u32,
    ) -> Result<PodindexResponse, CustomError> {
        let headers = podfetch_catalog::subscribe::podindex_headers(&ENVIRONMENT_SERVICE);
        let mut url = "https://api.podcastindex.org/api/1.0/podcasts/trending".to_string();
        let mut params = vec![("max", max.to_string())];
        if !categories.is_empty() {
            let joined = categories
                .iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join(",");
            params.push(("cat", joined));
        }
        if let Some(lang) = language
            && !lang.is_empty()
        {
            params.push(("lang", lang.to_string()));
        }

        let query = params
            .iter()
            .map(|(k, v)| format!("{}={}", k, urlencoding::encode(v)))
            .collect::<Vec<_>>()
            .join("&");
        url.push('?');
        url.push_str(&query);

        let result = http
            .get(&url)
            .headers(headers)
            .send()
            .await
            .map_err(map_reqwest_error)?;

        let status = result.status();
        let body = result.text().await.map_err(map_reqwest_error)?;

        if status.is_client_error() || status.is_server_error() {
            tracing::error!("Podcastindex trending error {status}: {body}");
            return Err(CustomErrorInner::BadRequest(body, Error).into());
        }

        serde_json::from_str::<PodindexResponse>(&body).map_err(|e| {
            tracing::error!("Could not parse Podcastindex trending response: {e}");
            CustomErrorInner::BadRequest(e.to_string(), Error).into()
        })
    }

    pub fn refresh_podcast(podcast: &Podcast, bus: &EventBus) -> Result<(), CustomError> {
        tracing::info!("Refreshing podcast: {}", podcast.name);
        crate::catalog_ports::refresh_episodes(podcast)?;
        Self::announce_refreshed(podcast, bus);
        Ok(())
    }

    /// Tells the other contexts that the podcast's episodes were refreshed
    /// from its feed; the media library then auto-downloads the latest ones.
    pub fn announce_refreshed(podcast: &Podcast, bus: &EventBus) {
        crate::podcast_events::publish(
            bus,
            &podfetch_catalog::events::PodcastRefreshed {
                podcast_id: podcast.id.clone(),
                podcast_name: podcast.name.clone(),
            },
        );
    }

    pub fn get_podcast_by_episode_id(&self, id: Uuid) -> Result<Podcast, CustomError> {
        self.podcast_repo
            .find_by_episode_id(id)
            .map_err(CustomError::from)?
            .map(Into::into)
            .ok_or_else(|| CustomErrorInner::NotFound(ErrorSeverity::Warning).into())
    }

    pub fn get_favorite_state(
        &self,
        user_id: Uuid,
        podcast_id: Uuid,
    ) -> Result<Option<bool>, CustomError> {
        self.favorite_repo
            .find_by_user_id_and_podcast_id(user_id, podcast_id)
            .map(|opt| opt.map(|f| f.favored))
            .map_err(CustomError::from)
    }

    #[tracing::instrument(skip(self))]
    pub fn get_all_podcasts_raw(&self) -> Result<Vec<Podcast>, CustomError> {
        self.podcast_repo
            .find_all()
            .map_err(CustomError::from)
            .map(|rows| rows.into_iter().map(Into::into).collect())
    }

    pub fn find_by_rss_feed(
        &self,
        rss_feed: &str,
    ) -> Result<Option<podfetch_catalog::domain::podcast::Podcast>, CustomError> {
        self.podcast_repo
            .find_by_rss_feed(rss_feed)
            .map_err(CustomError::from)
    }

    pub fn find_by_id(
        &self,
        id: Uuid,
    ) -> Result<Option<podfetch_catalog::domain::podcast::Podcast>, CustomError> {
        self.podcast_repo.find_by_id(id).map_err(CustomError::from)
    }

    pub fn get_podcast_by_rss_feed(&self, rss_feed: &str) -> Result<Podcast, CustomError> {
        self.podcast_repo
            .find_by_rss_feed(rss_feed)
            .map_err(CustomError::from)?
            .map(Into::into)
            .ok_or_else(|| CustomErrorInner::NotFound(ErrorSeverity::Warning).into())
    }

    pub fn get_podcast_by_directory_id(
        &self,
        podcast_id: &str,
    ) -> Result<Option<Podcast>, CustomError> {
        self.podcast_repo
            .find_by_directory_id(podcast_id)
            .map_err(CustomError::from)
            .map(|opt| opt.map(Into::into))
    }

    pub fn find_podcast_by_image_path(&self, path: &str) -> Result<Option<Podcast>, CustomError> {
        self.podcast_repo
            .find_by_image_path(path)
            .map_err(CustomError::from)
            .map(|opt| opt.map(Into::into))
    }

    pub fn update_podcast_name(&self, id: Uuid, new_name: &str) -> Result<(), CustomError> {
        self.podcast_repo
            .update_name(id, new_name)
            .map_err(CustomError::from)
    }

    pub fn delete_podcast(&self, id: Uuid) -> Result<(), CustomError> {
        self.podcast_repo.delete(id).map_err(CustomError::from)
    }

    pub fn delete_favorites_by_user_id(&self, user_id: Uuid) -> Result<(), CustomError> {
        self.favorite_repo
            .delete_by_user_id(user_id)
            .map_err(CustomError::from)
    }

    pub fn add_podcast_to_database(
        &self,
        collection_name: &str,
        collection_id: &str,
        feed_url: &str,
        image_url_1: &str,
        directory_name_to_insert: &str,
    ) -> Result<Podcast, CustomError> {
        self.podcast_repo
            .create(NewPodcast {
                name: collection_name.to_string(),
                directory_id: collection_id.to_string(),
                rssfeed: feed_url.to_string(),
                image_url: image_url_1.to_string(),
                directory_name: directory_name_to_insert.to_string(),
                added_by: None,
            })
            .map(Into::into)
            .map_err(CustomError::from)
    }

    pub fn update_original_image_url(
        &self,
        original_image_url_to_set: &str,
        podcast_id_to_find: Uuid,
    ) -> Result<(), CustomError> {
        self.podcast_repo
            .update_original_image_url(podcast_id_to_find, original_image_url_to_set)
            .map_err(CustomError::from)
    }

    pub fn update_podcast_image(
        &self,
        directory_id: &str,
        image_url: &str,
        download_location: &str,
    ) -> Result<(), CustomError> {
        self.podcast_repo
            .update_image_url_and_download_location(directory_id, image_url, download_location)
            .map_err(CustomError::from)
    }

    pub fn update_podcast_urls_on_redirect(
        &self,
        podcast_id_to_update: Uuid,
        new_url: &str,
    ) -> Result<(), CustomError> {
        self.podcast_repo
            .update_rss_feed(podcast_id_to_update, new_url)
            .map_err(CustomError::from)
    }

    pub fn query_for_podcast(query: &str) -> Result<Vec<PodcastEpisode>, CustomError> {
        use podfetch_catalog::domain::podcast_episode::PodcastEpisodeRepository;
        podfetch_catalog::persistence::podcast_episode::DieselPodcastEpisodeRepository::new(
            podfetch_persistence::db::database(),
        )
        .search_by_text(query)
        .map_err(CustomError::from)
        .and_then(crate::episodes::with_files)
    }

    /// Mirror subscription changes made on a GPodder device that shares its
    /// subscriptions with the web UI into the user's favorites.
    ///
    /// Only feeds that already exist in PodFetch can become favorites; the
    /// subscription rows themselves have already been written by the caller.
    /// Sets the user's favorite flag. gPodder sync mirrors the change into
    /// the subscriptions when it handles `library.podcast_favor_changed`.
    pub fn update_favor_podcast(
        &self,
        bus: &EventBus,
        id: Uuid,
        favored: bool,
        user_id: Uuid,
    ) -> Result<(), CustomError> {
        self.favorite_repo
            .update_podcast_favor(id, favored, user_id)
            .map_err(CustomError::from)?;
        crate::podcast_events::publish(
            bus,
            &podfetch_library::events::PodcastFavorChanged {
                user_id: user_id.into(),
                podcast_id: id,
                favored,
            },
        );
        Ok(())
    }

    /// Resolve a podcast by its pre-migration integer id (backwards-compat).
    pub fn get_podcast_by_legacy_id(&self, legacy_id: i64) -> Result<Podcast, CustomError> {
        self.podcast_repo
            .find_by_legacy_id(legacy_id)
            .map_err(CustomError::from)?
            .map(Into::into)
            .ok_or_else(|| CustomErrorInner::NotFound(ErrorSeverity::Warning).into())
    }

    /// Resolve a podcast by its pre-migration integer id, returning the raw row
    /// (panics on db error, mirroring [`get_podcast_by_id`]).
    pub fn get_podcast_by_legacy_id_raw(&self, legacy_id: i64) -> Option<Podcast> {
        self.podcast_repo
            .find_by_legacy_id(legacy_id)
            .ok()
            .flatten()
            .map(Into::into)
    }

    pub fn get_favored_podcasts(
        &self,
        requester: Principal,
        api_key: Option<&str>,
        server_url: &str,
    ) -> Result<Vec<PodcastDto>, CustomError> {
        let podcasts = self
            .podcast_repo
            .search(PodcastQuery {
                order: OrderCriteria::Asc,
                order_option: OrderOption::Title,
                title: None,
                only_ids: Some(self.favored_podcast_ids(requester.id.into())?),
            })
            .map_err(CustomError::from)?;
        self.with_library_context(podcasts, requester.id.into(), api_key, server_url)
    }

    /// The user's favorite flags for the given podcasts.
    pub fn favorites_of_podcasts(
        &self,
        user_id: Uuid,
        podcast_ids: &[Uuid],
    ) -> Result<HashMap<Uuid, bool>, CustomError> {
        Ok(self
            .favorite_repo
            .find_by_user_and_podcasts(user_id, podcast_ids)
            .map_err(CustomError::from)?
            .into_iter()
            .map(|favorite| (favorite.podcast_id, favorite.favored))
            .collect())
    }

    pub fn favored_podcast_ids(&self, user_id: Uuid) -> Result<Vec<Uuid>, CustomError> {
        Ok(self
            .favorite_repo
            .find_favored_by_user_id(user_id)
            .map_err(CustomError::from)?
            .into_iter()
            .map(|favorite| favorite.podcast_id)
            .collect())
    }

    /// API composition: podcasts come from the catalog, favorite flag and
    /// tags from the library, fetched in bulk for the whole list.
    fn with_library_context(
        &self,
        podcasts: Vec<podfetch_catalog::domain::podcast::Podcast>,
        user_id: Uuid,
        api_key: Option<&str>,
        server_url: &str,
    ) -> Result<Vec<PodcastDto>, CustomError> {
        let ids: Vec<Uuid> = podcasts.iter().map(|podcast| podcast.id).collect();
        let favored: HashMap<Uuid, bool> = self
            .favorite_repo
            .find_by_user_and_podcasts(user_id, &ids)
            .map_err(CustomError::from)?
            .into_iter()
            .map(|favorite| (favorite.podcast_id, favorite.favored))
            .collect();
        let mut tags = self.tags.get_tags_of_podcasts(&ids, user_id)?;
        Ok(podcasts
            .into_iter()
            .map(|podcast| {
                let favorite = favored.get(&podcast.id).copied();
                let podcast_tags = tags.remove(&podcast.id).unwrap_or_default();
                map_podcast_with_context_to_dto(
                    podcast,
                    favorite,
                    podcast_tags,
                    api_key,
                    server_url,
                )
            })
            .collect())
    }

    pub fn update_active_podcast(&self, id: Uuid) -> Result<(), CustomError> {
        let found = self
            .podcast_repo
            .find_by_id(id)
            .map_err(CustomError::from)?
            .ok_or_else(|| CustomError::from(CustomErrorInner::NotFound(ErrorSeverity::Warning)))?;
        self.podcast_repo
            .update_active(id, !found.active)
            .map_err(CustomError::from)
    }

    pub fn get_podcasts_by_ids(&self, ids: &[Uuid]) -> Result<Vec<Podcast>, CustomError> {
        self.podcast_repo
            .search(PodcastQuery {
                order: OrderCriteria::Asc,
                order_option: OrderOption::Title,
                title: None,
                only_ids: Some(ids.to_vec()),
            })
            .map(|podcasts| podcasts.into_iter().map(Into::into).collect())
            .map_err(CustomError::from)
    }

    pub fn get_podcast(&self, podcast_id_to_be_searched: Uuid) -> Result<Podcast, CustomError> {
        self.podcast_repo
            .find_by_id(podcast_id_to_be_searched)
            .map_err(CustomError::from)?
            .map(Into::into)
            .ok_or_else(|| CustomErrorInner::NotFound(ErrorSeverity::Warning).into())
    }

    pub fn get_podcasts(
        &self,
        u: &Principal,
        api_key: Option<&str>,
        server_url: &str,
    ) -> Result<Vec<PodcastDto>, CustomError> {
        let podcasts = self.podcast_repo.find_all().map_err(CustomError::from)?;
        self.with_library_context(podcasts, u.id.into(), api_key, server_url)
    }

    #[allow(
        clippy::too_many_arguments,
        reason = "the search filters of the podcast list endpoint, passed through as is"
    )]
    pub fn search_podcasts_favored(
        &self,
        order: OrderCriteria,
        title: Option<String>,
        latest_pub: OrderOption,
        designated_user_id: Uuid,
        tag: Option<String>,
        api_key: Option<&str>,
        server_url: &str,
    ) -> Result<Vec<PodcastDto>, CustomError> {
        let podcasts = self
            .podcast_repo
            .search(PodcastQuery {
                order,
                order_option: latest_pub,
                title,
                only_ids: Some(self.favored_podcast_ids(designated_user_id)?),
            })
            .map_err(CustomError::from)?;
        let mut dtos =
            self.with_library_context(podcasts, designated_user_id, api_key, server_url)?;
        if let Some(tag) = tag {
            dtos.retain(|podcast| podcast.tags.iter().any(|t| t.name == tag));
        }
        Ok(dtos)
    }

    #[allow(
        clippy::too_many_arguments,
        reason = "the search filters of the podcast list endpoint, passed through as is"
    )]
    pub fn search_podcasts(
        &self,
        order: OrderCriteria,
        title: Option<String>,
        latest_pub: OrderOption,
        tag: Option<String>,
        requester: &Principal,
        api_key: Option<&str>,
        server_url: &str,
    ) -> Result<Vec<PodcastDto>, CustomError> {
        let podcasts = self
            .podcast_repo
            .search(PodcastQuery {
                order,
                order_option: latest_pub,
                title,
                only_ids: None,
            })
            .map_err(CustomError::from)?;
        let mut dtos =
            self.with_library_context(podcasts, requester.id.into(), api_key, server_url)?;
        if let Some(tag) = tag {
            dtos.retain(|podcast| podcast.tags.iter().any(|t| t.id == tag));
        }
        Ok(dtos)
    }
}
