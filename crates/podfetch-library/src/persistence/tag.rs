use crate::domain::tag::{Tag, TagRepository, TagUpdate, TagsPodcast};
use common_infrastructure::db::{Database, PersistenceError};
use diesel::BoolExpressionMethods;
use diesel::JoinOnDsl;
use diesel::OptionalExtension;
use diesel::prelude::{AsChangeset, Insertable, Queryable};
use diesel::{ExpressionMethods, QueryDsl, RunQueryDsl};
use uuid::Uuid;

diesel::table! {
    tags (id) {
        id -> Text,
        name -> Text,
        user_id -> Text,
        description -> Nullable<Text>,
        created_at -> Timestamp,
        color -> Text,
    }
}

diesel::table! {
    tags_podcasts (tag_id, podcast_id) {
        tag_id -> Text,
        podcast_id -> Text,
    }
}

diesel::joinable!(tags_podcasts -> tags (tag_id));
diesel::allow_tables_to_appear_in_same_query!(tags, tags_podcasts);

#[derive(Queryable, Insertable, AsChangeset, Debug, Clone)]
#[diesel(table_name = tags)]
struct TagEntity {
    id: String,
    name: String,
    user_id: String,
    description: Option<String>,
    created_at: chrono::NaiveDateTime,
    color: String,
}

#[derive(Queryable, Insertable, Debug, Clone)]
#[diesel(table_name = tags_podcasts)]
struct TagsPodcastEntity {
    tag_id: String,
    podcast_id: String,
}

impl From<TagEntity> for Tag {
    fn from(value: TagEntity) -> Self {
        Self {
            id: value.id,
            name: value.name,
            user_id: Uuid::parse_str(&value.user_id).expect("valid uuid in db"),
            description: value.description,
            created_at: value.created_at,
            color: value.color,
        }
    }
}

impl From<Tag> for TagEntity {
    fn from(value: Tag) -> Self {
        Self {
            id: value.id,
            name: value.name,
            user_id: value.user_id.to_string(),
            description: value.description,
            created_at: value.created_at,
            color: value.color,
        }
    }
}

impl From<TagsPodcastEntity> for TagsPodcast {
    fn from(value: TagsPodcastEntity) -> Self {
        Self {
            tag_id: value.tag_id,
            podcast_id: Uuid::parse_str(&value.podcast_id).expect("valid uuid in db"),
        }
    }
}

pub struct DieselTagRepository {
    database: Database,
}

impl DieselTagRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl TagRepository for DieselTagRepository {
    type Error = PersistenceError;

    fn create(&self, tag: Tag) -> Result<Tag, Self::Error> {
        let entity = TagEntity::from(tag);
        let mut conn = self.database.connection()?;
        common_infrastructure::write_returning!(
            conn,
            diesel::insert_into(tags::table).values(&entity),
            tags::table.find(&entity.id),
            TagEntity
        )
        .map(Into::into)
        .map_err(Into::into)
    }

    fn get_tags(&self, user_id_to_find: Uuid) -> Result<Vec<Tag>, Self::Error> {
        use self::tags::dsl as tags_dsl;

        tags_dsl::tags
            .filter(tags_dsl::user_id.eq(user_id_to_find.to_string()))
            .load::<TagEntity>(&mut self.database.connection()?)
            .map(|tags| tags.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn get_tags_of_podcast(
        &self,
        podcast_id: Uuid,
        user_id_to_find: Uuid,
    ) -> Result<Vec<Tag>, Self::Error> {
        use self::tags::dsl as tags_dsl;
        use self::tags_podcasts::dsl as tags_podcasts_dsl;

        tags_dsl::tags
            .inner_join(tags_podcasts::table.on(tags_dsl::id.eq(tags_podcasts_dsl::tag_id)))
            .select(tags::all_columns)
            .filter(tags_podcasts_dsl::podcast_id.eq(podcast_id.to_string()))
            .filter(tags_dsl::user_id.eq(user_id_to_find.to_string()))
            .load::<TagEntity>(&mut self.database.connection()?)
            .map(|tags: Vec<TagEntity>| tags.into_iter().map(Into::into).collect())
            .map_err(Into::into)
    }

    fn get_tags_of_podcasts(
        &self,
        podcast_ids: &[Uuid],
        user_id_to_find: Uuid,
    ) -> Result<Vec<(Uuid, Tag)>, Self::Error> {
        use self::tags::dsl as tags_dsl;
        use self::tags_podcasts::dsl as tags_podcasts_dsl;

        if podcast_ids.is_empty() {
            return Ok(Vec::new());
        }
        tags_dsl::tags
            .inner_join(tags_podcasts::table.on(tags_dsl::id.eq(tags_podcasts_dsl::tag_id)))
            .select((tags_podcasts_dsl::podcast_id, tags::all_columns))
            .filter(tags_podcasts_dsl::podcast_id.eq_any(podcast_ids.iter().map(Uuid::to_string)))
            .filter(tags_dsl::user_id.eq(user_id_to_find.to_string()))
            .load::<(String, TagEntity)>(&mut self.database.connection()?)
            .map(|rows| {
                rows.into_iter()
                    .map(|(podcast_id, tag)| {
                        (
                            Uuid::parse_str(&podcast_id).expect("valid uuid in db"),
                            tag.into(),
                        )
                    })
                    .collect()
            })
            .map_err(Into::into)
    }

    fn get_tag_by_id_and_user_id(
        &self,
        tag_id: &str,
        user_id_to_find: Uuid,
    ) -> Result<Option<Tag>, Self::Error> {
        use self::tags::dsl as tags_dsl;

        tags_dsl::tags
            .filter(tags_dsl::id.eq(tag_id))
            .filter(tags_dsl::user_id.eq(user_id_to_find.to_string()))
            .first::<TagEntity>(&mut self.database.connection()?)
            .optional()
            .map(|tag| tag.map(Into::into))
            .map_err(Into::into)
    }

    fn update(&self, tag_id: &str, update: TagUpdate) -> Result<Tag, Self::Error> {
        use self::tags::dsl as tags_dsl;

        let mut conn = self.database.connection()?;
        common_infrastructure::write_returning!(
            conn,
            diesel::update(tags_dsl::tags.filter(tags_dsl::id.eq(tag_id))).set((
                tags_dsl::name.eq(update.name),
                tags_dsl::description.eq(update.description),
                tags_dsl::color.eq(update.color),
            )),
            tags_dsl::tags.find(tag_id),
            TagEntity
        )
        .map(Into::into)
        .map_err(Into::into)
    }

    fn delete(&self, tag_id: &str) -> Result<(), Self::Error> {
        use self::tags::dsl as tags_dsl;

        diesel::delete(tags_dsl::tags.filter(tags_dsl::id.eq(tag_id)))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn add_podcast_to_tag(
        &self,
        tag_id_to_insert: String,
        podcast_id_to_insert: Uuid,
    ) -> Result<TagsPodcast, Self::Error> {
        let entity = TagsPodcastEntity {
            tag_id: tag_id_to_insert,
            podcast_id: podcast_id_to_insert.to_string(),
        };
        diesel::insert_into(tags_podcasts::table)
            .values(&entity)
            .execute(&mut self.database.connection()?)?;
        Ok(entity.into())
    }

    fn delete_tag_podcasts(&self, tag_id: &str) -> Result<(), Self::Error> {
        use self::tags_podcasts::dsl as tags_podcasts_dsl;

        diesel::delete(tags_podcasts::table.filter(tags_podcasts_dsl::tag_id.eq(tag_id)))
            .execute(&mut self.database.connection()?)
            .map(|_| ())
            .map_err(Into::into)
    }

    fn delete_tag_podcasts_by_podcast_id_tag_id(
        &self,
        podcast_id: Uuid,
        tag_id: &str,
    ) -> Result<(), Self::Error> {
        use self::tags_podcasts::dsl as tags_podcasts_dsl;

        diesel::delete(
            tags_podcasts::table.filter(
                tags_podcasts_dsl::podcast_id
                    .eq(podcast_id.to_string())
                    .and(tags_podcasts_dsl::tag_id.eq(tag_id)),
            ),
        )
        .execute(&mut self.database.connection()?)
        .map(|_| ())
        .map_err(Into::into)
    }

    fn delete_tag_podcasts_by_podcast_id(&self, podcast_id: Uuid) -> Result<(), Self::Error> {
        use self::tags_podcasts::dsl as tags_podcasts_dsl;

        diesel::delete(
            tags_podcasts::table.filter(tags_podcasts_dsl::podcast_id.eq(podcast_id.to_string())),
        )
        .execute(&mut self.database.connection()?)
        .map(|_| ())
        .map_err(Into::into)
    }
}
