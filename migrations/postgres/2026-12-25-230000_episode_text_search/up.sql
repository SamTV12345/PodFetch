-- Text search over the episodes: trigrams let `ILIKE '%text%'` use the index,
-- so a search still finds text inside a word.
--
-- pg_trgm ships with PostgreSQL, but an installation can lack it or forbid
-- this user to enable it. The search gives the same results without the index,
-- only slower, so that must not keep PodFetch from starting.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE INDEX idx_podcast_episodes_text ON podcast_episodes
        USING GIN (name gin_trgm_ops, description gin_trgm_ops);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'No index for the episode search: %', SQLERRM;
END
$$;
