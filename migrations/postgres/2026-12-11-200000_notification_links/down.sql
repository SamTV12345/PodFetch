DROP INDEX notifications_status_created_at;
ALTER TABLE notifications DROP COLUMN detail;
ALTER TABLE notifications DROP COLUMN podcast_id;
ALTER TABLE notifications DROP COLUMN episode_id;
