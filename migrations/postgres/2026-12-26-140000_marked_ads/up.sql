-- Ads someone marked in a transcript: their text finds the same ad in the
-- podcast's other episodes.
CREATE TABLE marked_ads (
    id TEXT NOT NULL PRIMARY KEY,
    podcast_id TEXT NOT NULL REFERENCES podcasts (id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL
);

CREATE INDEX idx_marked_ads_podcast ON marked_ads (podcast_id);
