-- What a notification is about, so the UI can show the episode's cover and
-- podcast, open or play it, and retry a failed download; and the reason of
-- a failure apart from the episode's name. Older notifications have none.
ALTER TABLE notifications ADD COLUMN episode_id TEXT;
ALTER TABLE notifications ADD COLUMN podcast_id TEXT;
ALTER TABLE notifications ADD COLUMN detail TEXT;

-- The list reads the newest that aren't dismissed.
CREATE INDEX notifications_status_created_at ON notifications (status, created_at);
