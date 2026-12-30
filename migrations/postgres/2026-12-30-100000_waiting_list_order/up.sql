-- The place of a queued episode in the user's waiting list; NULL for every
-- other status. Lists that exist keep the order they were shown in so far:
-- newest episode first.
ALTER TABLE episode_triages ADD COLUMN position INTEGER;

UPDATE episode_triages
SET position = (
    SELECT ranked.place
    FROM (
        SELECT t.user_id,
               t.episode_id,
               ROW_NUMBER() OVER (
                   PARTITION BY t.user_id
                   ORDER BY e.date_of_recording DESC, t.episode_id
               ) - 1 AS place
        FROM episode_triages t
        LEFT JOIN podcast_episodes e ON e.id = t.episode_id
        WHERE t.status = 'queued'
    ) ranked
    WHERE ranked.user_id = episode_triages.user_id
      AND ranked.episode_id = episode_triages.episode_id
)
WHERE status = 'queued';
