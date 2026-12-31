-- The User-Agent sent to podcast hosts; NULL: the one of a current browser.
ALTER TABLE settings ADD COLUMN user_agent TEXT;
