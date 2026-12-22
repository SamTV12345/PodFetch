-- Places in an episode a user wants to find again.
CREATE TABLE bookmarks (
    id TEXT NOT NULL PRIMARY KEY,
    user_id TEXT NOT NULL,
    episode_id TEXT NOT NULL,
    -- Seconds from the start.
    "position" INTEGER NOT NULL CHECK ("position" >= 0),
    note TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL
);

CREATE INDEX idx_bookmarks_user_episode ON bookmarks (user_id, episode_id);
CREATE INDEX idx_bookmarks_episode ON bookmarks (episode_id);
