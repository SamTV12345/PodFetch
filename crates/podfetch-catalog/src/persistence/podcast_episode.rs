use crate::domain::podcast_episode::{
    EpisodeFilter, EpisodeSummary, NewPodcastEpisode, PodcastEpisode, PodcastEpisodeRepository,
};
use crate::domain::visibility::HiddenReason;
use common_infrastructure::db::{DBType, Database, PersistenceError};
#[cfg(feature = "sqlite")]
use diesel::dsl::sql;
use diesel::prelude::*;
#[cfg(feature = "sqlite")]
use diesel::sql_types::{Bool, Text};
use diesel::{ExpressionMethods, OptionalExtension, QueryDsl, RunQueryDsl, TextExpressionMethods};
use std::ops::DerefMut;
use uuid::Uuid;

diesel::table! {
    podcast_episodes (id) {
        id -> Text,
        legacy_id -> Nullable<BigInt>,
        podcast_id -> Text,
        episode_id -> Text,
        name -> Text,
        url -> Text,
        date_of_recording -> Text,
        image_url -> Text,
        total_time -> Integer,
        description -> Text,
        guid -> Text,
        episode_numbering_processed -> Bool,
        youtube_video_id -> Nullable<Text>,
        media_type -> Nullable<Text>,
        hidden_reason -> Nullable<Text>,
    }
}

diesel::table! {
    podcasts (id) {
        id -> Text,
        name -> Text,
        directory_id -> Text,
        rssfeed -> Text,
        image_url -> Text,
        summary -> Nullable<Text>,
        language -> Nullable<Text>,
        explicit -> Text,
        keywords -> Nullable<Text>,
        last_build_date -> Nullable<Text>,
        author -> Nullable<Text>,
        active -> Bool,
        original_image_url -> Text,
        directory_name -> Text,
        download_location -> Nullable<Text>,
    }
}

diesel::allow_tables_to_appear_in_same_query!(podcast_episodes, podcasts);

/// Ids per query when selecting by a list of ids: well below the bind
/// parameter limit of SQLite and Postgres.
const ID_CHUNK: usize = 500;

/// An episode as stored in `podcast_episodes`. Its file state is the media
/// library's (`episode_files`); the catalog neither reads nor joins it.
#[derive(Queryable, Debug, Clone, PartialEq, Eq)]
struct EpisodeRow {
    id: String,
    legacy_id: Option<i64>,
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
    youtube_video_id: Option<String>,
    media_type: Option<String>,
    hidden_reason: Option<String>,
}

/// The catalog columns of an episode, for updates. Not `hidden_reason`: that
/// changes only through `set_hidden_reason`, so saving an episode from a copy
/// that does not know it cannot show a hidden episode again.
#[derive(AsChangeset, Debug, Clone)]
#[diesel(table_name = podcast_episodes, treat_none_as_null = true)]
struct CatalogChangeset {
    legacy_id: Option<i64>,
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
    youtube_video_id: Option<String>,
    media_type: Option<String>,
}

impl From<&PodcastEpisode> for CatalogChangeset {
    fn from(entity: &PodcastEpisode) -> Self {
        Self {
            legacy_id: entity.legacy_id,
            podcast_id: entity.podcast_id.to_string(),
            episode_id: entity.episode_id.clone(),
            name: entity.name.clone(),
            url: entity.url.clone(),
            date_of_recording: entity.date_of_recording.clone(),
            image_url: entity.image_url.clone(),
            total_time: entity.total_time,
            description: entity.description.clone(),
            guid: entity.guid.clone(),
            episode_numbering_processed: entity.episode_numbering_processed,
            youtube_video_id: entity.youtube_video_id.clone(),
            media_type: entity.media_type.clone(),
        }
    }
}

#[derive(Insertable, Debug, Clone)]
#[diesel(table_name = podcast_episodes)]
struct NewEpisodeRow {
    id: String,
    legacy_id: Option<i64>,
    podcast_id: String,
    episode_id: String,
    name: String,
    url: String,
    date_of_recording: String,
    image_url: String,
    total_time: i32,
    description: String,
    guid: String,
    youtube_video_id: Option<String>,
    media_type: Option<String>,
    hidden_reason: Option<String>,
}

impl From<EpisodeRow> for PodcastEpisode {
    fn from(row: EpisodeRow) -> Self {
        Self {
            id: Uuid::parse_str(&row.id).expect("valid uuid in db"),
            legacy_id: row.legacy_id,
            podcast_id: Uuid::parse_str(&row.podcast_id).expect("valid uuid in db"),
            episode_id: row.episode_id,
            name: row.name,
            url: row.url,
            date_of_recording: row.date_of_recording,
            image_url: row.image_url,
            total_time: row.total_time,
            description: row.description,
            guid: row.guid,
            episode_numbering_processed: row.episode_numbering_processed,
            youtube_video_id: row.youtube_video_id,
            media_type: row.media_type,
            hidden_reason: row.hidden_reason.as_deref().and_then(HiddenReason::parse),
        }
    }
}

impl From<NewPodcastEpisode> for NewEpisodeRow {
    fn from(episode: NewPodcastEpisode) -> Self {
        Self {
            id: Uuid::now_v7().to_string(),
            legacy_id: None,
            podcast_id: episode.podcast_id.to_string(),
            episode_id: episode.episode_id,
            name: episode.name,
            url: episode.url,
            date_of_recording: episode.date_of_recording,
            image_url: episode.image_url,
            total_time: episode.total_time,
            description: episode.description,
            guid: episode.guid,
            youtube_video_id: episode.youtube_video_id,
            media_type: episode.media_type,
            hidden_reason: episode
                .hidden_reason
                .map(|reason| reason.as_str().to_owned()),
        }
    }
}

pub struct DieselPodcastEpisodeRepository {
    database: Database,
}

impl DieselPodcastEpisodeRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }

    fn load_by_id(&self, id: &str) -> Result<PodcastEpisode, PersistenceError> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::id.eq(id))
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .map(Into::into)
            .map_err(Into::into)
    }
}

#[derive(diesel::QueryableByName)]
struct EpisodeId {
    #[diesel(sql_type = diesel::sql_types::Text)]
    id: String,
}

impl PodcastEpisodeRepository for DieselPodcastEpisodeRepository {
    type Error = PersistenceError;

    fn create(&self, episode: NewPodcastEpisode) -> Result<PodcastEpisode, Self::Error> {
        let row = NewEpisodeRow::from(episode);
        let id = row.id.clone();
        diesel::insert_into(podcast_episodes::table)
            .values(row)
            .execute(&mut self.database.connection()?)?;
        self.load_by_id(&id)
    }

    fn find_by_id(&self, id: Uuid) -> Result<Option<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::id.eq(id.to_string()))
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_legacy_id(&self, legacy_id: i64) -> Result<Option<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::legacy_id.eq(legacy_id))
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_episode_id(&self, episode_id: &str) -> Result<Option<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::episode_id.eq(episode_id))
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_url(
        &self,
        url: &str,
        podcast_id: Option<Uuid>,
    ) -> Result<Option<PodcastEpisode>, Self::Error> {
        let mut query = podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::url.eq(url))
            .into_boxed();

        if let Some(pid) = podcast_id {
            query = query.filter(podcast_episodes::podcast_id.eq(pid.to_string()));
        }

        query
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_guid(&self, guid: &str) -> Result<Option<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::guid.eq(guid))
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_newest(
        &self,
        filter: &EpisodeFilter,
        before: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error> {
        if filter.podcast_ids.as_ref().is_some_and(Vec::is_empty)
            || filter.episode_ids.as_ref().is_some_and(Vec::is_empty)
        {
            return Ok(Vec::new());
        }
        let mut query = podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::hidden_reason.is_null())
            .order(podcast_episodes::date_of_recording.desc())
            .limit(limit)
            .into_boxed();
        if let Some(ids) = &filter.podcast_ids {
            query =
                query.filter(podcast_episodes::podcast_id.eq_any(ids.iter().map(Uuid::to_string)));
        }
        if let Some(ids) = &filter.episode_ids {
            query = query.filter(podcast_episodes::id.eq_any(ids.iter().map(Uuid::to_string)));
        }
        if let Some(before) = before {
            query = query.filter(podcast_episodes::date_of_recording.lt(before.to_owned()));
        }
        query
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|rows| rows.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn count_matching(
        &self,
        filter: &EpisodeFilter,
        guids: Option<&[String]>,
    ) -> Result<i64, Self::Error> {
        if filter.podcast_ids.as_ref().is_some_and(Vec::is_empty)
            || filter.episode_ids.as_ref().is_some_and(Vec::is_empty)
            || guids.is_some_and(<[String]>::is_empty)
        {
            return Ok(0);
        }
        let mut query = podcast_episodes::table
            .count()
            .filter(podcast_episodes::hidden_reason.is_null())
            .into_boxed();
        if let Some(ids) = &filter.podcast_ids {
            query =
                query.filter(podcast_episodes::podcast_id.eq_any(ids.iter().map(Uuid::to_string)));
        }
        if let Some(ids) = &filter.episode_ids {
            query = query.filter(podcast_episodes::id.eq_any(ids.iter().map(Uuid::to_string)));
        }
        if let Some(guids) = guids {
            query = query.filter(podcast_episodes::guid.eq_any(guids));
        }
        query
            .get_result::<i64>(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn summarize(&self, guids: Option<&[String]>) -> Result<Vec<EpisodeSummary>, Self::Error> {
        let mut query = podcast_episodes::table
            .filter(podcast_episodes::hidden_reason.is_null())
            .group_by(podcast_episodes::podcast_id)
            .select((
                podcast_episodes::podcast_id,
                diesel::dsl::count_star(),
                diesel::dsl::max(podcast_episodes::date_of_recording),
            ))
            .into_boxed();
        if let Some(guids) = guids {
            query = query.filter(podcast_episodes::guid.eq_any(guids));
        }
        query
            .load::<(String, i64, Option<String>)>(&mut self.database.connection()?)
            .map(|rows| {
                rows.into_iter()
                    .filter_map(|(podcast_id, episodes, newest)| {
                        Some(EpisodeSummary {
                            podcast_id: Uuid::parse_str(&podcast_id).ok()?,
                            episodes,
                            newest,
                        })
                    })
                    .collect()
            })
            .map_err(Into::into)
    }

    fn search_by_text(&self, text: &str, limit: i64) -> Result<Vec<PodcastEpisode>, Self::Error> {
        let pattern = format!("%{text}%");
        let rows = match self.database.connection()?.deref_mut() {
            #[cfg(feature = "sqlite")]
            DBType::Sqlite(conn) => podcast_episodes::table
                .select(podcast_episodes::all_columns)
                .filter(podcast_episodes::hidden_reason.is_null())
                .filter(
                    // One lookup per column: with an OR, FTS5 cannot use its index.
                    sql::<Bool>(
                        "podcast_episodes.rowid IN (\
                         SELECT rowid FROM podcast_episodes_fts WHERE name LIKE ",
                    )
                    .bind::<Text, _>(pattern.clone())
                    .sql(" UNION SELECT rowid FROM podcast_episodes_fts WHERE description LIKE ")
                    .bind::<Text, _>(pattern.clone())
                    .sql(")"),
                )
                .order((
                    podcast_episodes::name.like(pattern).desc(),
                    podcast_episodes::date_of_recording.desc(),
                ))
                .limit(limit)
                .load::<EpisodeRow>(conn)?,
            #[cfg(feature = "postgresql")]
            DBType::Postgresql(conn) => podcast_episodes::table
                .select(podcast_episodes::all_columns)
                .filter(podcast_episodes::hidden_reason.is_null())
                .filter(
                    podcast_episodes::name
                        .ilike(pattern.clone())
                        .or(podcast_episodes::description.ilike(pattern.clone())),
                )
                .order((
                    podcast_episodes::name.ilike(pattern).desc(),
                    podcast_episodes::date_of_recording.desc(),
                ))
                .limit(limit)
                .load::<EpisodeRow>(conn)?,
            #[cfg(feature = "mysql")]
            DBType::Mysql(conn) => {
                diesel::define_sql_function!(fn lower(x: diesel::sql_types::Text) -> diesel::sql_types::Text);
                // The columns are compared by their bytes.
                let pattern = pattern.to_lowercase();
                podcast_episodes::table
                    .select(podcast_episodes::all_columns)
                    .filter(podcast_episodes::hidden_reason.is_null())
                    .filter(
                        lower(podcast_episodes::name)
                            .like(pattern.clone())
                            .or(lower(podcast_episodes::description).like(pattern.clone())),
                    )
                    .order((
                        lower(podcast_episodes::name).like(pattern).desc(),
                        podcast_episodes::date_of_recording.desc(),
                    ))
                    .limit(limit)
                    .load::<EpisodeRow>(conn)?
            }
        };
        Ok(rows.into_iter().map(Into::into).collect())
    }

    fn find_by_guids(&self, guids: &[String]) -> Result<Vec<PodcastEpisode>, Self::Error> {
        let conn = &mut self.database.connection()?;
        let mut found = Vec::new();
        // Chunked to stay below the bind parameter limit.
        for chunk in guids.chunks(500) {
            let rows = podcast_episodes::table
                .select(podcast_episodes::all_columns)
                .filter(podcast_episodes::guid.eq_any(chunk))
                .load::<EpisodeRow>(conn)?;
            found.extend(rows.into_iter().map(Into::into));
        }
        Ok(found)
    }

    fn find_by_ids(&self, ids: &[Uuid]) -> Result<Vec<PodcastEpisode>, Self::Error> {
        let conn = &mut self.database.connection()?;
        let mut found = Vec::new();
        for chunk in ids.chunks(ID_CHUNK) {
            let chunk: Vec<String> = chunk.iter().map(ToString::to_string).collect();
            let rows = podcast_episodes::table
                .select(podcast_episodes::all_columns)
                .filter(podcast_episodes::id.eq_any(chunk))
                .load::<EpisodeRow>(conn)?;
            found.extend(rows.into_iter().map(Into::into));
        }
        Ok(found)
    }

    fn get_page_among(
        &self,
        ids: &[Uuid],
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error> {
        let conn = &mut self.database.connection()?;
        // Each chunk yields its newest `limit`; the page is the newest
        // `limit` of those.
        let mut found: Vec<EpisodeRow> = Vec::new();
        for chunk in ids.chunks(ID_CHUNK) {
            let chunk: Vec<String> = chunk.iter().map(ToString::to_string).collect();
            let mut query = podcast_episodes::table
                .select(podcast_episodes::all_columns)
                .filter(podcast_episodes::id.eq_any(chunk))
                .filter(podcast_episodes::hidden_reason.is_null())
                .order(podcast_episodes::date_of_recording.desc())
                .limit(limit)
                .into_boxed();
            if let Some(last_date) = last_date {
                query = query.filter(podcast_episodes::date_of_recording.lt(last_date));
            }
            found.extend(query.load::<EpisodeRow>(conn)?);
        }
        found.sort_by(|a, b| b.date_of_recording.cmp(&a.date_of_recording));
        found.truncate(usize::try_from(limit).unwrap_or(0));
        Ok(found.into_iter().map(Into::into).collect())
    }

    fn find_by_podcast_id(&self, podcast_id: Uuid) -> Result<Vec<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::podcast_id.eq(podcast_id.to_string()))
            .filter(podcast_episodes::hidden_reason.is_null())
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|entities| entities.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn find_hidden_by_podcast_id(
        &self,
        podcast_id: Uuid,
    ) -> Result<Vec<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::podcast_id.eq(podcast_id.to_string()))
            .filter(podcast_episodes::hidden_reason.is_not_null())
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|rows| rows.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn set_hidden_reason(&self, id: Uuid, reason: Option<HiddenReason>) -> Result<(), Self::Error> {
        diesel::update(podcast_episodes::table.filter(podcast_episodes::id.eq(id.to_string())))
            .set(podcast_episodes::hidden_reason.eq(reason.map(HiddenReason::as_str)))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update(&self, episode: &PodcastEpisode) -> Result<(), Self::Error> {
        diesel::update(
            podcast_episodes::table.filter(podcast_episodes::id.eq(episode.id.to_string())),
        )
        .set(CatalogChangeset::from(episode))
        .execute(&mut self.database.connection()?)
        .map(|_| ())
        .map_err(Into::into)
    }

    fn delete(&self, id: Uuid) -> Result<(), Self::Error> {
        let id = id.to_string();
        // The other contexts removed what they keep about the episode
        // before (see `podcast_removal` in the web crate).
        diesel::delete(podcast_episodes::table.filter(podcast_episodes::id.eq(&id)))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn delete_by_podcast_id(&self, podcast_id: Uuid) -> Result<(), Self::Error> {
        let podcast_id = podcast_id.to_string();
        // The other contexts removed what they keep about the episodes
        // before (see `podcast_removal` in the web crate).
        diesel::delete(podcast_episodes::table.filter(podcast_episodes::podcast_id.eq(&podcast_id)))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn query_by_url_like(&self, url_pattern: &str) -> Result<Option<PodcastEpisode>, Self::Error> {
        let pattern = format!("%{url_pattern}%");
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::url.like(pattern))
            .first::<EpisodeRow>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn get_episodes_page(
        &self,
        podcast_id: Uuid,
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error> {
        let mut query = podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::podcast_id.eq(podcast_id.to_string()))
            .filter(podcast_episodes::hidden_reason.is_null())
            .order(podcast_episodes::date_of_recording.desc())
            .limit(limit)
            .into_boxed();
        if let Some(last_date) = last_date {
            query = query.filter(podcast_episodes::date_of_recording.lt(last_date.to_owned()));
        }
        query
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|rows| rows.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn get_position_of_episode(
        &self,
        timestamp: &str,
        podcast_id: Uuid,
    ) -> Result<usize, Self::Error> {
        let result = podcast_episodes::table
            .filter(podcast_episodes::podcast_id.eq(podcast_id.to_string()))
            .filter(podcast_episodes::hidden_reason.is_null())
            .filter(podcast_episodes::date_of_recording.le(timestamp))
            .count()
            .get_result::<i64>(&mut self.database.connection()?)
            .map_err(PersistenceError::from)?;
        Ok(result.saturating_sub(1) as usize)
    }

    fn get_total_episode_count(&self, podcast_id: Uuid) -> Result<usize, Self::Error> {
        let count = podcast_episodes::table
            .filter(podcast_episodes::podcast_id.eq(podcast_id.to_string()))
            .filter(podcast_episodes::hidden_reason.is_null())
            .count()
            .get_result::<i64>(&mut self.database.connection()?)
            .map_err(PersistenceError::from)?;
        Ok(count as usize)
    }

    fn get_last_n_episodes(
        &self,
        podcast_id: Uuid,
        n: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::podcast_id.eq(podcast_id.to_string()))
            .filter(podcast_episodes::hidden_reason.is_null())
            .limit(n)
            .order(podcast_episodes::date_of_recording.desc())
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|entities| entities.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn get_all(&self) -> Result<Vec<PodcastEpisode>, Self::Error> {
        podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::hidden_reason.is_null())
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|entities| entities.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn get_inbox_episodes(
        &self,
        exclude_episode_ids: &[Uuid],
        last_date: Option<&str>,
        limit: i64,
    ) -> Result<Vec<PodcastEpisode>, Self::Error> {
        let exclude: Vec<String> = exclude_episode_ids
            .iter()
            .map(ToString::to_string)
            .collect();

        // `ne_all` on an empty list renders as an always-true predicate in
        // Diesel, so an untouched inbox correctly returns every candidate.
        // The inbox captures every new episode regardless of download state;
        // downloaded-but-not-yet-triaged episodes show up here too.
        let mut query = podcast_episodes::table
            .select(podcast_episodes::all_columns)
            .filter(podcast_episodes::id.ne_all(exclude))
            .filter(podcast_episodes::hidden_reason.is_null())
            .order(podcast_episodes::date_of_recording.desc())
            .limit(limit)
            .into_boxed();

        if let Some(last_date_str) = last_date {
            query = query.filter(podcast_episodes::date_of_recording.lt(last_date_str));
        }

        query
            .load::<EpisodeRow>(&mut self.database.connection()?)
            .map(|entities| entities.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn get_inbox_episode_ids(
        &self,
        exclude_episode_ids: &[Uuid],
    ) -> Result<Vec<String>, Self::Error> {
        let exclude: Vec<String> = exclude_episode_ids
            .iter()
            .map(ToString::to_string)
            .collect();
        podcast_episodes::table
            .select(podcast_episodes::id)
            .filter(podcast_episodes::id.ne_all(exclude))
            .filter(podcast_episodes::hidden_reason.is_null())
            .load::<String>(&mut self.database.connection()?)
            .map_err(Into::into)
    }

    fn get_episodes_by_podcast_to_k(&self, top_k: i64) -> Result<Vec<PodcastEpisode>, Self::Error> {
        let mut conn = self.database.connection()?;

        // The newest `top_k` episodes of every podcast ... (as a window: MySQL
        // allows no LIMIT in the subquery of an IN)
        let ids: Vec<String> = diesel::sql_query(format!(
            "SELECT id FROM (SELECT id, RANK() OVER (\
             PARTITION BY podcast_id ORDER BY date_of_recording DESC) AS place \
             FROM podcast_episodes WHERE hidden_reason IS NULL) ranked \
             WHERE place <= {top_k}"
        ))
        .load::<EpisodeId>(&mut conn)?
        .into_iter()
        .map(|row| row.id)
        .collect();
        // ... with their file state.
        let mut found = Vec::new();
        for chunk in ids.chunks(500) {
            let rows = podcast_episodes::table
                .select(podcast_episodes::all_columns)
                .filter(podcast_episodes::id.eq_any(chunk))
                .load::<EpisodeRow>(&mut conn)?;
            found.extend(rows.into_iter().map(Into::into));
        }
        Ok(found)
    }

    fn update_guid(&self, episode_id: &str, guid: &str) -> Result<(), Self::Error> {
        diesel::update(podcast_episodes::table.filter(podcast_episodes::episode_id.eq(episode_id)))
            .set(podcast_episodes::guid.eq(guid))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update_total_time(&self, episode_id: &str, total_time: i32) -> Result<(), Self::Error> {
        diesel::update(podcast_episodes::table.filter(podcast_episodes::episode_id.eq(episode_id)))
            .set(podcast_episodes::total_time.eq(total_time))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update_episode_numbering_processed(
        &self,
        episode_id: &str,
        processed: bool,
    ) -> Result<(), Self::Error> {
        diesel::update(podcast_episodes::table.filter(podcast_episodes::episode_id.eq(episode_id)))
            .set(podcast_episodes::episode_numbering_processed.eq(processed))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }
}
