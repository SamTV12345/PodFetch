use crate::db::{Database, PersistenceError};
use diesel::insert_into;
use diesel::prelude::{AsChangeset, Identifiable, Insertable, Queryable};
use diesel::{ExpressionMethods, OptionalExtension, RunQueryDsl};
use podfetch_domain::settings::{Setting, SettingRepository};
use uuid::Uuid;

diesel::table! {
    settings (id) {
        id -> Text,
        episode_numbering -> Bool,
        auto_download -> Bool,
        auto_update -> Bool,
        auto_cleanup -> Bool,
        auto_cleanup_days -> Integer,
        podcast_prefill -> Integer,
        replace_invalid_characters -> Bool,
        use_existing_filename -> Bool,
        replacement_strategy -> Text,
        episode_format -> Text,
        podcast_format -> Text,
        direct_paths -> Bool,
        auto_transcode_opus -> Bool,
        use_one_cover_for_all_episodes -> Bool,
        max_parallel_downloads -> Integer,
        sponsorblock_enabled -> Bool,
        nfo_format -> Text,
        cover_filename -> Text,
        polling_interval -> Nullable<Integer>,
        normalize_loudness -> Bool,
        first_episode_number -> Integer,
        user_agent -> Nullable<Text>,
    }
}

#[derive(Queryable, Insertable, Identifiable, AsChangeset, Debug, Clone)]
#[diesel(table_name = settings)]
// "Standard" (None) must clear the interval and the user agent, not leave
// them as they were.
#[diesel(treat_none_as_null = true)]
struct SettingEntity {
    id: String,
    episode_numbering: bool,
    auto_download: bool,
    auto_update: bool,
    auto_cleanup: bool,
    auto_cleanup_days: i32,
    podcast_prefill: i32,
    replace_invalid_characters: bool,
    use_existing_filename: bool,
    replacement_strategy: String,
    episode_format: String,
    podcast_format: String,
    direct_paths: bool,
    auto_transcode_opus: bool,
    use_one_cover_for_all_episodes: bool,
    max_parallel_downloads: i32,
    sponsorblock_enabled: bool,
    nfo_format: String,
    cover_filename: String,
    polling_interval: Option<i32>,
    normalize_loudness: bool,
    first_episode_number: i32,
    user_agent: Option<String>,
}

impl From<SettingEntity> for Setting {
    fn from(value: SettingEntity) -> Self {
        Self {
            id: Uuid::parse_str(&value.id).expect("valid uuid in db"),
            episode_numbering: value.episode_numbering,
            auto_download: value.auto_download,
            auto_update: value.auto_update,
            auto_cleanup: value.auto_cleanup,
            auto_cleanup_days: value.auto_cleanup_days,
            podcast_prefill: value.podcast_prefill,
            replace_invalid_characters: value.replace_invalid_characters,
            use_existing_filename: value.use_existing_filename,
            replacement_strategy: value.replacement_strategy,
            episode_format: value.episode_format,
            podcast_format: value.podcast_format,
            direct_paths: value.direct_paths,
            auto_transcode_opus: value.auto_transcode_opus,
            use_one_cover_for_all_episodes: value.use_one_cover_for_all_episodes,
            max_parallel_downloads: value.max_parallel_downloads,
            sponsorblock_enabled: value.sponsorblock_enabled,
            nfo_format: value.nfo_format,
            cover_filename: value.cover_filename,
            polling_interval: value.polling_interval,
            normalize_loudness: value.normalize_loudness,
            first_episode_number: value.first_episode_number,
            user_agent: value.user_agent,
        }
    }
}

impl From<Setting> for SettingEntity {
    fn from(value: Setting) -> Self {
        Self {
            id: value.id.to_string(),
            episode_numbering: value.episode_numbering,
            auto_download: value.auto_download,
            auto_update: value.auto_update,
            auto_cleanup: value.auto_cleanup,
            auto_cleanup_days: value.auto_cleanup_days,
            podcast_prefill: value.podcast_prefill,
            replace_invalid_characters: value.replace_invalid_characters,
            use_existing_filename: value.use_existing_filename,
            replacement_strategy: value.replacement_strategy,
            episode_format: value.episode_format,
            podcast_format: value.podcast_format,
            direct_paths: value.direct_paths,
            auto_transcode_opus: value.auto_transcode_opus,
            use_one_cover_for_all_episodes: value.use_one_cover_for_all_episodes,
            max_parallel_downloads: value.max_parallel_downloads,
            sponsorblock_enabled: value.sponsorblock_enabled,
            nfo_format: value.nfo_format,
            cover_filename: value.cover_filename,
            polling_interval: value.polling_interval,
            normalize_loudness: value.normalize_loudness,
            first_episode_number: value.first_episode_number,
            user_agent: value.user_agent,
        }
    }
}

pub struct DieselSettingsRepository {
    database: Database,
}

impl DieselSettingsRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl SettingRepository for DieselSettingsRepository {
    type Error = PersistenceError;

    fn get_settings(&self) -> Result<Option<Setting>, Self::Error> {
        use self::settings::dsl::*;

        settings
            .first::<SettingEntity>(&mut self.database.connection()?)
            .optional()
            .map(|setting| setting.map(Into::into))
            .map_err(Into::into)
    }

    fn update_settings(&self, setting: Setting) -> Result<Setting, Self::Error> {
        use self::settings::dsl::*;

        let mut conn = self.database.connection()?;
        let setting_to_update = settings.first::<SettingEntity>(&mut conn)?;

        common_infrastructure::write_returning!(
            conn,
            diesel::update(&setting_to_update).set(SettingEntity::from(setting)),
            diesel::QueryDsl::find(settings, setting_to_update.id),
            SettingEntity
        )
        .map(Into::into)
        .map_err(Into::into)
    }

    fn insert_default_settings(&self) -> Result<(), Self::Error> {
        use self::settings::dsl::*;

        let mut conn = self.database.connection()?;
        insert_into(settings)
            .values((
                id.eq(podfetch_domain::ids::new_id().to_string()),
                episode_numbering.eq(false),
                auto_update.eq(true),
                auto_download.eq(true),
                auto_cleanup.eq(true),
                auto_cleanup_days.eq(30),
                podcast_prefill.eq(5),
                replace_invalid_characters.eq(false),
                use_existing_filename.eq(false),
                replacement_strategy.eq("replace-with-dash"),
                episode_format.eq("{episodeTitle}"),
                podcast_format.eq("{podcastTitle}"),
                direct_paths.eq(false),
                auto_transcode_opus.eq(false),
                use_one_cover_for_all_episodes.eq(false),
                max_parallel_downloads.eq(3),
                sponsorblock_enabled.eq(true),
                nfo_format.eq("off"),
                cover_filename.eq("image"),
            ))
            .execute(&mut conn)
            .map(|_| ())
            .map_err(Into::into)
    }
}

#[cfg(all(test, feature = "sqlite"))]
mod tests {
    use super::*;
    use crate::db::test_db::setup;

    #[test]
    fn nfo_format_and_cover_filename_round_trip() {
        let test_db = setup();
        let repo = DieselSettingsRepository::new(test_db.database.clone());
        if repo.get_settings().expect("get").is_none() {
            repo.insert_default_settings().expect("insert default");
        }

        let mut s = repo.get_settings().expect("get").expect("present");
        s.nfo_format = "album".to_string();
        s.cover_filename = "cover".to_string();
        s.episode_numbering = true;
        let updated = repo.update_settings(s).expect("update");
        assert_eq!(updated.nfo_format, "album");
        assert_eq!(updated.cover_filename, "cover");
        assert!(updated.episode_numbering);

        let reread = repo.get_settings().expect("get").expect("present");
        assert_eq!(reread.nfo_format, "album");
        assert_eq!(reread.cover_filename, "cover");
        assert!(reread.episode_numbering);
    }
}
