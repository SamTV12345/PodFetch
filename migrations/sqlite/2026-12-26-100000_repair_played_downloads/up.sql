-- An episode that a GPodder client downloaded and then played was stored as a
-- `download` with a position. Only a play has a position, so these are plays.
-- Their total was lost; the catalog knows how long the episode is.
UPDATE episodes
SET action = 'play',
    total = COALESCE(total, (
        SELECT NULLIF(MAX(pe.total_time), 0)
        FROM podcast_episodes pe
        WHERE pe.guid = episodes.guid
    ))
WHERE action = 'download' AND position > 0;
