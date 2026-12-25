-- Episode pages of a podcast, and the newest episodes of every podcast.
CREATE INDEX idx_podcast_episodes_podcast_date ON podcast_episodes (podcast_id, date_of_recording);
-- Timeline and inbox: the newest episodes over all podcasts.
CREATE INDEX idx_podcast_episodes_date ON podcast_episodes (date_of_recording);

-- "Last played": the newest action per episode of a user.
CREATE INDEX idx_episodes_user_episode_time ON episodes (user_id, episode, timestamp);
-- The playback position of an episode.
CREATE INDEX idx_episodes_user_guid_time ON episodes (user_id, guid, timestamp);

-- Every access to a downloaded file looks up its path in both columns.
CREATE INDEX idx_episode_files_episode_path ON episode_files (file_episode_path);
CREATE INDEX idx_episode_files_image_path ON episode_files (file_image_path);

-- Removing episodes: without these, each removed episode reads the whole table.
CREATE INDEX idx_listening_events_episode_db_id ON listening_events (podcast_episode_db_id);
CREATE INDEX idx_playlist_items_episode ON playlist_items (episode);
CREATE INDEX idx_favorite_podcast_episodes_episode ON favorite_podcast_episodes (episode_id);
CREATE INDEX idx_episode_triages_episode ON episode_triages (episode_id);
