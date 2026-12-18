-- Per podcast: episodes shorter or longer than these limits (in seconds) are
-- not shown, offered or downloaded. NULL: no limit on that side.
ALTER TABLE podcast_settings ADD COLUMN min_duration_seconds INTEGER;
ALTER TABLE podcast_settings ADD COLUMN max_duration_seconds INTEGER;

-- Why an episode is left out of listings, feeds and downloads (NULL: it is
-- not). Text, so further reasons need no migration. Such an episode stays in
-- the table, so the feed refresh knows it and does not ask for it again.
ALTER TABLE podcast_episodes ADD COLUMN hidden_reason TEXT;
