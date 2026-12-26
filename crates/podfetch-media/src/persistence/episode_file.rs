use crate::files::domain::{EpisodeFile, EpisodeFileRepository, FileSelection};
use chrono::NaiveDateTime;
use common_infrastructure::db::{Database, PersistenceError};
use common_infrastructure::error::CustomError;
use diesel::prelude::*;

diesel::table! {
    episode_files (episode_id) {
        episode_id -> Text,
        download_time -> Nullable<Timestamp>,
        file_episode_path -> Nullable<Text>,
        file_image_path -> Nullable<Text>,
        download_location -> Nullable<Text>,
        deleted -> Bool,
    }
}

#[derive(Queryable, Insertable, Debug, Clone, PartialEq, Eq)]
#[diesel(table_name = episode_files)]
struct FileRow {
    episode_id: String,
    download_time: Option<NaiveDateTime>,
    file_episode_path: Option<String>,
    file_image_path: Option<String>,
    download_location: Option<String>,
    deleted: bool,
}

impl From<FileRow> for EpisodeFile {
    fn from(row: FileRow) -> Self {
        Self {
            episode_id: row.episode_id,
            download_time: row.download_time,
            file_episode_path: row.file_episode_path,
            file_image_path: row.file_image_path,
            download_location: row.download_location,
            deleted: row.deleted,
        }
    }
}

impl From<&EpisodeFile> for FileRow {
    fn from(file: &EpisodeFile) -> Self {
        Self {
            episode_id: file.episode_id.clone(),
            download_time: file.download_time,
            file_episode_path: file.file_episode_path.clone(),
            file_image_path: file.file_image_path.clone(),
            download_location: file.download_location.clone(),
            deleted: file.deleted,
        }
    }
}

pub struct DieselEpisodeFileRepository {
    database: Database,
}

impl DieselEpisodeFileRepository {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

impl EpisodeFileRepository for DieselEpisodeFileRepository {
    fn find(&self, episode_id: &str) -> Result<Option<EpisodeFile>, CustomError> {
        let row = episode_files::table
            .filter(episode_files::episode_id.eq(episode_id))
            .first::<FileRow>(&mut self.database.connection()?)
            .optional()
            .map_err(PersistenceError::from)?;
        Ok(row.map(Into::into))
    }

    fn find_many(&self, episode_ids: &[String]) -> Result<Vec<EpisodeFile>, CustomError> {
        let conn = &mut self.database.connection()?;
        let mut found = Vec::new();
        // Chunked to stay below the bind parameter limit.
        for chunk in episode_ids.chunks(500) {
            let rows = episode_files::table
                .filter(episode_files::episode_id.eq_any(chunk))
                .load::<FileRow>(conn)
                .map_err(PersistenceError::from)?;
            found.extend(rows.into_iter().map(EpisodeFile::from));
        }
        Ok(found)
    }

    fn find_by_path(&self, path: &str) -> Result<Option<EpisodeFile>, CustomError> {
        let row = episode_files::table
            .filter(
                episode_files::file_episode_path
                    .eq(path)
                    .or(episode_files::file_image_path.eq(path)),
            )
            .first::<FileRow>(&mut self.database.connection()?)
            .optional()
            .map_err(PersistenceError::from)?;
        Ok(row.map(Into::into))
    }

    fn audio_below(&self, directory: &str) -> Result<Vec<(String, String)>, CustomError> {
        let escaped = directory
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        episode_files::table
            .filter(
                episode_files::file_episode_path
                    .like(format!("{escaped}%"))
                    .escape('\\'),
            )
            .select((
                episode_files::episode_id,
                episode_files::file_episode_path.assume_not_null(),
            ))
            .load::<(String, String)>(&mut self.database.connection()?)
            .map_err(|e| PersistenceError::from(e).into())
    }

    fn select(&self, selection: &FileSelection) -> Result<Vec<String>, CustomError> {
        let mut query = episode_files::table
            .select(episode_files::episode_id)
            .order(episode_files::episode_id.asc())
            .into_boxed();
        query = match selection {
            FileSelection::Downloaded => query
                .filter(episode_files::download_location.is_not_null())
                .filter(episode_files::deleted.eq(false)),
            FileSelection::DeletedByUser => query.filter(episode_files::deleted.eq(true)),
            FileSelection::DownloadedBefore(cutoff) => {
                query.filter(episode_files::download_time.lt(*cutoff))
            }
            FileSelection::WithFileAfter { after, limit } => {
                let query = query
                    .filter(episode_files::file_episode_path.is_not_null())
                    .limit(*limit);
                match after {
                    Some(after) => query.filter(episode_files::episode_id.gt(after.clone())),
                    None => query,
                }
            }
        };
        query
            .load::<String>(&mut self.database.connection()?)
            .map_err(|e| PersistenceError::from(e).into())
    }

    fn modify(
        &self,
        episode_id: &str,
        change: &mut dyn FnMut(&mut EpisodeFile),
    ) -> Result<(), CustomError> {
        let mut conn = self.database.connection()?;
        conn.transaction::<_, diesel::result::Error, _>(|conn| {
            // Write first: a SQLite transaction that reads before it writes
            // fails at once with "database is locked" (no busy wait) when
            // another connection wrote in between. This no-op update takes
            // the write lock up front (on Postgres: the row lock).
            diesel::update(episode_files::table.filter(episode_files::episode_id.eq(episode_id)))
                .set(episode_files::deleted.eq(episode_files::deleted))
                .execute(conn)?;
            let mut file = episode_files::table
                .filter(episode_files::episode_id.eq(episode_id))
                .first::<FileRow>(conn)
                .optional()?
                .map_or_else(|| EpisodeFile::none(episode_id), Into::into);
            change(&mut file);
            diesel::delete(episode_files::table.filter(episode_files::episode_id.eq(episode_id)))
                .execute(conn)?;
            if !file.is_empty() {
                diesel::insert_into(episode_files::table)
                    .values(FileRow::from(&file))
                    .execute(conn)?;
            }
            Ok(())
        })
        .map_err(PersistenceError::from)?;
        Ok(())
    }

    fn forget(&self, episode_ids: &[String]) -> Result<(), CustomError> {
        diesel::delete(episode_files::table.filter(episode_files::episode_id.eq_any(episode_ids)))
            .execute(&mut self.database.connection()?)
            .map_err(PersistenceError::from)?;
        Ok(())
    }
}
