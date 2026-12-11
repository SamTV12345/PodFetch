-- How often feeds are checked, in minutes: instance-wide (NULL: the
-- POLLING_INTERVAL environment variable) and per podcast (NULL: the
-- instance-wide value).
ALTER TABLE settings ADD COLUMN polling_interval INTEGER;
ALTER TABLE podcast_settings ADD COLUMN polling_interval INTEGER;

-- When each podcast's feed was last checked, so the scheduler checks each
-- one when it is due rather than all at once.
CREATE TABLE feed_checks (
    podcast_id TEXT PRIMARY KEY NOT NULL REFERENCES podcasts (id) ON DELETE CASCADE,
    last_checked_at TIMESTAMP NOT NULL
);

-- Existing podcasts count as checked now: their next check comes one interval
-- after the upgrade, not all at once at startup.
INSERT INTO feed_checks (podcast_id, last_checked_at) SELECT id, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FROM podcasts;
