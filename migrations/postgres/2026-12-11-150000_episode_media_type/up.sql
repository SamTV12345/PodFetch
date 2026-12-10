-- The enclosure's type from the feed (e.g. audio/mpeg, video/mp4), so video
-- episodes are known without guessing from the URL. Filled on the next feed
-- refresh for existing episodes.
ALTER TABLE podcast_episodes ADD COLUMN media_type TEXT;
