-- Text search over the episodes. The trigram tokenizer lets `LIKE '%text%'`
-- use the index, so a search still finds text inside a word. `detail=none`
-- keeps the index small, and the text itself stays in podcast_episodes only.
CREATE VIRTUAL TABLE podcast_episodes_fts USING fts5(
    name,
    description,
    content='podcast_episodes',
    content_rowid='rowid',
    tokenize='trigram',
    detail=none
);
INSERT INTO podcast_episodes_fts(podcast_episodes_fts) VALUES ('rebuild');

CREATE TRIGGER podcast_episodes_fts_ai AFTER INSERT ON podcast_episodes BEGIN
    INSERT INTO podcast_episodes_fts(rowid, name, description)
        VALUES (new.rowid, new.name, new.description);
END;
CREATE TRIGGER podcast_episodes_fts_ad AFTER DELETE ON podcast_episodes BEGIN
    INSERT INTO podcast_episodes_fts(podcast_episodes_fts, rowid, name, description)
        VALUES ('delete', old.rowid, old.name, old.description);
END;
-- Every feed refresh writes all episodes back; only a changed text costs time.
CREATE TRIGGER podcast_episodes_fts_au AFTER UPDATE OF name, description ON podcast_episodes
WHEN old.name IS NOT new.name OR old.description IS NOT new.description BEGIN
    INSERT INTO podcast_episodes_fts(podcast_episodes_fts, rowid, name, description)
        VALUES ('delete', old.rowid, old.name, old.description);
    INSERT INTO podcast_episodes_fts(rowid, name, description)
        VALUES (new.rowid, new.name, new.description);
END;
