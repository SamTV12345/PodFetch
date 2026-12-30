use crate::domain::ordering::{OrderCriteria, OrderOption};
use crate::domain::podcast::{
    NewPodcast, Podcast, PodcastMetadataUpdate, PodcastQuery, PodcastRepository,
};
use common_infrastructure::db::{DBType, Database, PersistenceError};
use diesel::prelude::*;
use diesel::{ExpressionMethods, JoinOnDsl, OptionalExtension, QueryDsl, RunQueryDsl};
use uuid::Uuid;

diesel::table! {
    former_feed_urls (feed_url) {
        feed_url -> Text,
        podcast_id -> Text,
    }
}

diesel::table! {
    podcasts (id) {
        id -> Text,
        legacy_id -> Nullable<BigInt>,
        name -> Text,
        directory_id -> Text,
        rssfeed -> Text,
        image_url -> Text,
        summary -> Nullable<Text>,
        language -> Nullable<Text>,
        explicit -> Nullable<Text>,
        keywords -> Nullable<Text>,
        last_build_date -> Nullable<Text>,
        author -> Nullable<Text>,
        active -> Bool,
        original_image_url -> Text,
        directory_name -> Text,
        download_location -> Nullable<Text>,
        guid -> Nullable<Text>,
        added_by -> Nullable<Text>,
    }
}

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
    }
}

diesel::allow_tables_to_appear_in_same_query!(podcasts, podcast_episodes);

#[derive(Queryable, Identifiable, Selectable, Debug, Clone, Default)]
#[diesel(table_name = podcasts)]
pub struct PodcastEntity {
    pub id: String,
    pub legacy_id: Option<i64>,
    pub name: String,
    pub directory_id: String,
    pub rssfeed: String,
    pub image_url: String,
    pub summary: Option<String>,
    pub language: Option<String>,
    pub explicit: Option<String>,
    pub keywords: Option<String>,
    pub last_build_date: Option<String>,
    pub author: Option<String>,
    pub active: bool,
    pub original_image_url: String,
    pub directory_name: String,
    pub download_location: Option<String>,
    pub guid: Option<String>,
    pub added_by: Option<String>,
}

#[derive(Insertable, Debug, Clone)]
#[diesel(table_name = podcasts)]
struct NewPodcastEntity {
    id: String,
    legacy_id: Option<i64>,
    name: String,
    directory_id: String,
    rssfeed: String,
    image_url: String,
    original_image_url: String,
    directory_name: String,
    added_by: Option<String>,
}

impl From<PodcastEntity> for Podcast {
    fn from(entity: PodcastEntity) -> Self {
        Self {
            id: Uuid::parse_str(&entity.id).expect("valid uuid in db"),
            legacy_id: entity.legacy_id,
            name: entity.name,
            directory_id: entity.directory_id,
            rssfeed: entity.rssfeed,
            image_url: entity.image_url,
            summary: entity.summary,
            language: entity.language,
            explicit: entity.explicit,
            keywords: entity.keywords,
            last_build_date: entity.last_build_date,
            author: entity.author,
            active: entity.active,
            original_image_url: entity.original_image_url,
            directory_name: entity.directory_name,
            download_location: entity.download_location,
            guid: entity.guid,
            added_by: entity
                .added_by
                .as_deref()
                .map(|s| Uuid::parse_str(s).expect("valid uuid in db")),
        }
    }
}

impl From<Podcast> for PodcastEntity {
    fn from(value: Podcast) -> Self {
        Self {
            id: value.id.to_string(),
            legacy_id: value.legacy_id,
            name: value.name,
            directory_id: value.directory_id,
            rssfeed: value.rssfeed,
            image_url: value.image_url,
            summary: value.summary,
            language: value.language,
            explicit: value.explicit,
            keywords: value.keywords,
            last_build_date: value.last_build_date,
            author: value.author,
            active: value.active,
            original_image_url: value.original_image_url,
            directory_name: value.directory_name,
            download_location: value.download_location,
            guid: value.guid,
            added_by: value.added_by.map(|u| u.to_string()),
        }
    }
}

impl From<NewPodcast> for NewPodcastEntity {
    fn from(podcast: NewPodcast) -> Self {
        Self {
            id: Uuid::now_v7().to_string(),
            legacy_id: None,
            name: podcast.name,
            directory_id: podcast.directory_id,
            rssfeed: podcast.rssfeed,
            image_url: podcast.image_url.clone(),
            original_image_url: podcast.image_url,
            directory_name: podcast.directory_name,
            added_by: podcast.added_by.map(|u| u.to_string()),
        }
    }
}

/// The latest podcast that moved away from a URL is the one it stands for.
fn remember(
    conn: &mut DBType,
    podcast_id: &str,
    feed_url: &str,
) -> Result<(), diesel::result::Error> {
    diesel::delete(former_feed_urls::table.filter(former_feed_urls::feed_url.eq(feed_url)))
        .execute(conn)?;
    diesel::insert_into(former_feed_urls::table)
        .values((
            former_feed_urls::feed_url.eq(feed_url),
            former_feed_urls::podcast_id.eq(podcast_id),
        ))
        .execute(conn)?;
    Ok(())
}

pub struct DieselPodcastRepository {
    database: Database,
}

impl DieselPodcastRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl PodcastRepository for DieselPodcastRepository {
    type Error = PersistenceError;

    fn create(&self, podcast: NewPodcast) -> Result<Podcast, Self::Error> {
        let entity = NewPodcastEntity::from(podcast);
        let mut conn = self.database.connection()?;
        common_infrastructure::write_returning!(
            conn,
            diesel::insert_into(podcasts::table).values(&entity),
            podcasts::table.find(&entity.id),
            PodcastEntity
        )
        .map(Into::into)
        .map_err(Into::into)
    }

    fn find_by_id(&self, id: Uuid) -> Result<Option<Podcast>, Self::Error> {
        podcasts::table
            .filter(podcasts::id.eq(id.to_string()))
            .first::<PodcastEntity>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_legacy_id(&self, legacy_id: i64) -> Result<Option<Podcast>, Self::Error> {
        podcasts::table
            .filter(podcasts::legacy_id.eq(legacy_id))
            .first::<PodcastEntity>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_rss_feed(&self, rss_feed: &str) -> Result<Option<Podcast>, Self::Error> {
        let mut conn = self.database.connection()?;
        let current = podcasts::table
            .filter(podcasts::rssfeed.eq(rss_feed))
            .first::<PodcastEntity>(&mut conn)
            .optional()?;
        if let Some(podcast) = current {
            return Ok(Some(podcast.into()));
        }
        let moved = former_feed_urls::table
            .filter(former_feed_urls::feed_url.eq(rss_feed))
            .select(former_feed_urls::podcast_id)
            .first::<String>(&mut conn)
            .optional()?;
        let Some(podcast_id) = moved else {
            return Ok(None);
        };
        podcasts::table
            .filter(podcasts::id.eq(podcast_id))
            .first::<PodcastEntity>(&mut conn)
            .optional()
            .map(|podcast| podcast.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_directory_id(&self, directory_id: &str) -> Result<Option<Podcast>, Self::Error> {
        podcasts::table
            .filter(podcasts::directory_id.eq(directory_id))
            .first::<PodcastEntity>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_track_id(&self, track_id: i64) -> Result<Option<Podcast>, Self::Error> {
        // track_id is stored as string in directory_id
        podcasts::table
            .filter(podcasts::directory_id.eq(track_id.to_string()))
            .first::<PodcastEntity>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_image_path(&self, path: &str) -> Result<Option<Podcast>, Self::Error> {
        podcasts::table
            .filter(podcasts::image_url.eq(path))
            .first::<PodcastEntity>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_by_episode_id(&self, episode_id: Uuid) -> Result<Option<Podcast>, Self::Error> {
        podcasts::table
            .inner_join(podcast_episodes::table.on(podcast_episodes::podcast_id.eq(podcasts::id)))
            .filter(podcast_episodes::id.eq(episode_id.to_string()))
            .select(podcasts::all_columns)
            .first::<PodcastEntity>(&mut self.database.connection()?)
            .optional()
            .map(|opt| opt.map(Into::into))
            .map_err(Into::into)
    }

    fn find_all(&self) -> Result<Vec<Podcast>, Self::Error> {
        podcasts::table
            .load::<PodcastEntity>(&mut self.database.connection()?)
            .map(|entities| entities.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn search(&self, query: PodcastQuery) -> Result<Vec<Podcast>, Self::Error> {
        diesel::define_sql_function!(fn lower(x: diesel::sql_types::Text) -> diesel::sql_types::Text);

        let mut sql = podcasts::table.into_boxed();
        sql = match (query.order_option, query.order) {
            (OrderOption::Title, OrderCriteria::Asc) => sql.order_by(podcasts::name.asc()),
            (OrderOption::Title, OrderCriteria::Desc) => sql.order_by(podcasts::name.desc()),
            (OrderOption::PublishedDate, OrderCriteria::Asc) => {
                sql.order_by(podcasts::last_build_date.asc())
            }
            (OrderOption::PublishedDate, OrderCriteria::Desc) => {
                sql.order_by(podcasts::last_build_date.desc())
            }
        };
        if let Some(title) = query.title {
            sql = sql.filter(lower(podcasts::name).like(format!("%{}%", title.to_lowercase())));
        }
        if let Some(ids) = query.only_ids {
            if ids.is_empty() {
                return Ok(Vec::new());
            }
            sql = sql.filter(podcasts::id.eq_any(ids.iter().map(Uuid::to_string)));
        }
        sql.load::<PodcastEntity>(&mut self.database.connection()?)
            .map(|entities| entities.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn update_metadata(&self, update: PodcastMetadataUpdate) -> Result<(), Self::Error> {
        diesel::update(podcasts::table.filter(podcasts::id.eq(update.id.to_string())))
            .set((
                podcasts::author.eq(update.author),
                podcasts::keywords.eq(update.keywords),
                podcasts::explicit.eq(update.explicit),
                podcasts::language.eq(update.language),
                podcasts::summary.eq(update.description),
                podcasts::last_build_date.eq(update.last_build_date),
                podcasts::guid.eq(update.guid),
            ))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update_active(&self, id: Uuid, active: bool) -> Result<(), Self::Error> {
        diesel::update(podcasts::table.filter(podcasts::id.eq(id.to_string())))
            .set(podcasts::active.eq(active))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update_name(&self, id: Uuid, name: &str) -> Result<(), Self::Error> {
        diesel::update(podcasts::table.filter(podcasts::id.eq(id.to_string())))
            .set(podcasts::name.eq(name))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update_rss_feed(&self, id: Uuid, rss_feed: &str) -> Result<(), Self::Error> {
        diesel::update(podcasts::table.filter(podcasts::id.eq(id.to_string())))
            .set(podcasts::rssfeed.eq(rss_feed))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn move_feed(&self, id: Uuid, new_url: &str) -> Result<(), Self::Error> {
        let id = id.to_string();
        self.database
            .connection()?
            .transaction::<_, diesel::result::Error, _>(|conn| {
                let old_url = podcasts::table
                    .filter(podcasts::id.eq(&id))
                    .select(podcasts::rssfeed)
                    .first::<String>(conn)?;
                if old_url == new_url {
                    return Ok(());
                }
                remember(conn, &id, &old_url)?;
                diesel::update(podcasts::table.filter(podcasts::id.eq(&id)))
                    .set(podcasts::rssfeed.eq(new_url))
                    .execute(conn)?;
                Ok(())
            })
            .map_err(Into::into)
    }

    fn remember_former_feed(&self, id: Uuid, feed_url: &str) -> Result<(), Self::Error> {
        self.database
            .connection()?
            .transaction(|conn| remember(conn, &id.to_string(), feed_url))
            .map_err(Into::into)
    }

    fn update_original_image_url(&self, id: Uuid, image_url: &str) -> Result<(), Self::Error> {
        diesel::update(podcasts::table.filter(podcasts::id.eq(id.to_string())))
            .set(podcasts::original_image_url.eq(image_url))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn update_image_url_and_download_location(
        &self,
        directory_id: &str,
        image_url: &str,
        download_location: &str,
    ) -> Result<(), Self::Error> {
        diesel::update(podcasts::table.filter(podcasts::directory_id.eq(directory_id)))
            .set((
                podcasts::image_url.eq(image_url),
                podcasts::download_location.eq(Some(download_location.to_string())),
            ))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn delete(&self, id: Uuid) -> Result<(), Self::Error> {
        diesel::delete(podcasts::table.filter(podcasts::id.eq(id.to_string())))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn count_by_added_by(&self, user_id: Uuid) -> Result<i64, Self::Error> {
        use diesel::dsl::count_star;
        podcasts::table
            .filter(podcasts::added_by.eq(user_id.to_string()))
            .select(count_star())
            .first::<i64>(&mut self.database.connection()?)
            .map_err(Into::into)
    }
}
