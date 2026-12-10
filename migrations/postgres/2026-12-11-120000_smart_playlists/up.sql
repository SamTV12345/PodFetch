-- A smart playlist keeps its rules here (JSON) instead of a fixed list of
-- episodes; NULL for an ordinary playlist.
ALTER TABLE playlists ADD COLUMN rules TEXT;
