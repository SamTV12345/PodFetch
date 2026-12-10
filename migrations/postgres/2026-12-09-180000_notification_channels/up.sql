-- Where notifications go besides the in-app list: any number of ntfy,
-- Gotify, Telegram and webhook channels, configured in the settings.
-- `config` holds the channel's settings as JSON; its shape depends on
-- `kind` (see podfetch-notifications' ChannelConfig).
CREATE TABLE notification_channels (
    id                 TEXT PRIMARY KEY NOT NULL,
    name               TEXT NOT NULL,
    kind               TEXT NOT NULL,
    config             TEXT NOT NULL,
    link_base_url      TEXT NULL,
    enabled            BOOLEAN NOT NULL DEFAULT TRUE,
    on_new_episode     BOOLEAN NOT NULL DEFAULT TRUE,
    on_download_failed BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMP NOT NULL
);
