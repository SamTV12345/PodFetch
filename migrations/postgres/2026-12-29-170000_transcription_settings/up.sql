-- The transcription service as set up in the UI, in at most one row. NULL:
-- not set; an environment variable wins over what is stored here.
CREATE TABLE transcription_settings (
    id INTEGER NOT NULL PRIMARY KEY,
    base_url TEXT,
    api_key TEXT,
    model TEXT,
    timeout_seconds INTEGER
);
