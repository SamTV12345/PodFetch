-- The number a podcast's oldest episode gets: instance-wide (0, as before)
-- and per podcast (NULL: the instance-wide value).
ALTER TABLE settings ADD COLUMN first_episode_number INTEGER NOT NULL DEFAULT 0;
ALTER TABLE podcast_settings ADD COLUMN first_episode_number INTEGER;
