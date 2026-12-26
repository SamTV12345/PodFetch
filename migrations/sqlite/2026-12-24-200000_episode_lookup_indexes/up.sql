-- A feed refresh looks up every item by guid, and the API looks episodes up
-- by episode_id. Without an index each lookup reads the whole table.
CREATE INDEX idx_podcast_episodes_guid ON podcast_episodes (guid);
CREATE INDEX idx_podcast_episodes_episode_id ON podcast_episodes (episode_id);
