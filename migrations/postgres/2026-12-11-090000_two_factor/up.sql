-- Two-factor login (TOTP). A row exists from the start of the setup;
-- login asks for codes once `enabled` is set. `recovery_codes` holds the
-- SHA-256 hashes of the unused recovery codes, one per line.
CREATE TABLE user_totp (
    user_id        TEXT PRIMARY KEY NOT NULL,
    secret         TEXT NOT NULL,
    enabled        BOOLEAN NOT NULL DEFAULT FALSE,
    last_used_step BIGINT NOT NULL DEFAULT 0,
    recovery_codes TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMP NOT NULL
);

-- Logins made with password and code. Clients send the token in place of
-- the password; only its SHA-256 is stored.
CREATE TABLE login_sessions (
    token_hash   TEXT PRIMARY KEY NOT NULL,
    user_id      TEXT NOT NULL,
    created_at   TIMESTAMP NOT NULL,
    last_used_at TIMESTAMP NOT NULL
);
CREATE INDEX login_sessions_user_idx ON login_sessions (user_id);
