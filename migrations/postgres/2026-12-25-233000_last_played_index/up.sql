-- "Last played" reads the newest actions of a user, page by page.
CREATE INDEX idx_episodes_user_time ON episodes (user_id, timestamp);
