-- Feed URLs that podcasts have moved away from. Clients and directories keep
-- using the old one, and it still means the same podcast.
CREATE TABLE former_feed_urls (
    feed_url TEXT PRIMARY KEY NOT NULL,
    podcast_id TEXT NOT NULL REFERENCES podcasts (id) ON DELETE CASCADE
);
CREATE INDEX idx_former_feed_urls_podcast ON former_feed_urls (podcast_id);
