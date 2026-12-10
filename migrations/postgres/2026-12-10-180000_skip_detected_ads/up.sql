-- Whether the player skips the ads PodFetch finds in chapters and
-- transcripts of any podcast (not only SponsorBlock's YouTube segments).
ALTER TABLE sponsorblock_user_settings ADD COLUMN skip_detected_ads BOOLEAN NOT NULL DEFAULT TRUE;
