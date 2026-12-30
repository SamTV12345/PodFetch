-- The whole schema as of 2026-12-30, matching migrations/sqlite and
-- migrations/postgres up to 2026-12-30-100000_waiting_list_order. Support for
-- MySQL and MariaDB starts here, so there is nothing older to migrate; every
-- later schema change is a migration in all three directories.
--
-- Differences to the other two databases:
-- * Text is compared by its bytes (utf8mb4_bin), as SQLite and PostgreSQL do.
-- * MySQL can't index text of any length. Long columns (URLs, paths, names)
--   are indexed by their first characters and kept unique by their SHA-256.
-- * MySQL commits after every statement. IF NOT EXISTS lets an interrupted
--   first start go on where it stopped.

-- Read when the full-text index of the transcripts is created: a search for
-- "the" or "who" has to find something.
SET SESSION innodb_ft_enable_stopword = 0;

CREATE TABLE IF NOT EXISTS `audiobookshelf_authors` (
    `id` VARCHAR(255) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `asin` LONGTEXT,
    `description` LONGTEXT,
    `image_path` LONGTEXT,
    `name_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`name`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `audiobookshelf_authors_name_key` (`name_hash`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_book_audio_files` (
    `id` VARCHAR(255) NOT NULL,
    `book_id` VARCHAR(255) NOT NULL,
    `idx` INTEGER NOT NULL,
    `ino` LONGTEXT,
    `path` LONGTEXT NOT NULL,
    `relative_path` LONGTEXT NOT NULL,
    `ext` LONGTEXT NOT NULL,
    `mime_type` LONGTEXT NOT NULL,
    `duration` DOUBLE DEFAULT 0 NOT NULL,
    `bitrate` INTEGER DEFAULT 0 NOT NULL,
    `codec` LONGTEXT NOT NULL,
    `channels` INTEGER DEFAULT 0 NOT NULL,
    `sample_rate` INTEGER DEFAULT 0 NOT NULL,
    `track_num` INTEGER,
    `disc_num` INTEGER,
    `embedded_cover_path` LONGTEXT,
    PRIMARY KEY (`id`),
    KEY `audiobookshelf_book_audio_files_book_idx` (`book_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_book_authors` (
    `book_id` VARCHAR(255) NOT NULL,
    `author_id` VARCHAR(255) NOT NULL,
    PRIMARY KEY (`book_id`, `author_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_book_chapters` (
    `id` VARCHAR(255) NOT NULL,
    `book_id` VARCHAR(255) NOT NULL,
    `idx` INTEGER NOT NULL,
    `start_time` DOUBLE NOT NULL,
    `end_time` DOUBLE NOT NULL,
    `title` LONGTEXT NOT NULL,
    PRIMARY KEY (`id`),
    KEY `audiobookshelf_book_chapters_book_idx` (`book_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_book_narrators` (
    `book_id` VARCHAR(255) NOT NULL,
    `narrator_id` VARCHAR(255) NOT NULL,
    PRIMARY KEY (`book_id`, `narrator_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_book_series` (
    `book_id` VARCHAR(255) NOT NULL,
    `series_id` VARCHAR(255) NOT NULL,
    `sequence` LONGTEXT,
    PRIMARY KEY (`book_id`, `series_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_books` (
    `id` VARCHAR(255) NOT NULL,
    `library_id` VARCHAR(255) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `subtitle` LONGTEXT,
    `description` LONGTEXT,
    `publisher` LONGTEXT,
    `published_year` LONGTEXT,
    `published_date` LONGTEXT,
    `isbn` LONGTEXT,
    `asin` LONGTEXT,
    `language` LONGTEXT,
    `explicit` BOOLEAN DEFAULT FALSE NOT NULL,
    `cover_path` LONGTEXT,
    `duration_seconds` DOUBLE DEFAULT 0 NOT NULL,
    `ino` LONGTEXT,
    `folder_path` LONGTEXT NOT NULL,
    `last_scan` DATETIME(6),
    `added_at` DATETIME(6) NOT NULL,
    `updated_at` DATETIME(6) NOT NULL,
    `folder_path_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`folder_path`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `audiobookshelf_books_folder_idx` (`folder_path_hash`),
    KEY `audiobookshelf_books_library_idx` (`library_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_libraries` (
    `id` VARCHAR(255) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `media_type` LONGTEXT NOT NULL,
    `icon` LONGTEXT DEFAULT ('database') NOT NULL,
    `display_order` INTEGER DEFAULT 1 NOT NULL,
    `folder_paths` LONGTEXT DEFAULT ('[]') NOT NULL,
    `metadata_precedence` LONGTEXT DEFAULT ('[]') NOT NULL,
    `created_at` DATETIME(6) NOT NULL,
    `updated_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_listening_sessions` (
    `id` VARCHAR(255) NOT NULL,
    `library_id` LONGTEXT,
    `library_item_id` LONGTEXT NOT NULL,
    `episode_id` LONGTEXT,
    `media_type` LONGTEXT NOT NULL,
    `duration` DOUBLE DEFAULT 0 NOT NULL,
    `position_seconds` DOUBLE DEFAULT 0 NOT NULL,
    `time_listening` DOUBLE DEFAULT 0 NOT NULL,
    `play_method` INTEGER DEFAULT 0 NOT NULL,
    `started_at` DATETIME(6) NOT NULL,
    `updated_at` DATETIME(6) NOT NULL,
    `display_title` LONGTEXT,
    `display_author` LONGTEXT,
    `cover_path` LONGTEXT,
    `user_id` VARCHAR(255) NOT NULL,
    PRIMARY KEY (`id`),
    KEY `audiobookshelf_listening_sessions_user_idx` (`user_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_media_progress` (
    `id` VARCHAR(255) NOT NULL,
    `library_item_id` VARCHAR(255) NOT NULL,
    `episode_id` VARCHAR(255),
    `media_type` LONGTEXT NOT NULL,
    `duration` DOUBLE DEFAULT 0 NOT NULL,
    `position_seconds` DOUBLE DEFAULT 0 NOT NULL,
    `progress` DOUBLE DEFAULT 0 NOT NULL,
    `is_finished` BOOLEAN DEFAULT FALSE NOT NULL,
    `hide_from_continue_listening` BOOLEAN DEFAULT FALSE NOT NULL,
    `last_update` DATETIME(6) NOT NULL,
    `started_at` DATETIME(6) NOT NULL,
    `finished_at` DATETIME(6),
    `user_id` VARCHAR(255) NOT NULL,
    `episode_key` VARCHAR(255) GENERATED ALWAYS AS (COALESCE(`episode_id`, '')) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `audiobookshelf_media_progress_user_item_episode_idx` (`user_id`, `library_item_id`, `episode_key`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_narrators` (
    `id` VARCHAR(255) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `name_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`name`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `audiobookshelf_narrators_name_key` (`name_hash`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_playback_sessions` (
    `id` VARCHAR(255) NOT NULL,
    `library_id` LONGTEXT,
    `library_item_id` LONGTEXT NOT NULL,
    `episode_id` LONGTEXT,
    `media_type` LONGTEXT NOT NULL,
    `play_method` INTEGER DEFAULT 0 NOT NULL,
    `position_seconds` DOUBLE DEFAULT 0 NOT NULL,
    `duration` DOUBLE DEFAULT 0 NOT NULL,
    `started_at` DATETIME(6) NOT NULL,
    `updated_at` DATETIME(6) NOT NULL,
    `finished_at` DATETIME(6),
    `time_listening_total` DOUBLE DEFAULT 0 NOT NULL,
    `display_title` LONGTEXT,
    `display_author` LONGTEXT,
    `cover_path` LONGTEXT,
    `media_metadata_json` LONGTEXT,
    `device_info_json` LONGTEXT,
    `user_id` VARCHAR(255) NOT NULL,
    PRIMARY KEY (`id`),
    KEY `audiobookshelf_playback_sessions_user_idx` (`user_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `audiobookshelf_series` (
    `id` VARCHAR(255) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `description` LONGTEXT,
    `name_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`name`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `audiobookshelf_series_name_key` (`name_hash`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `bookmarks` (
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `episode_id` VARCHAR(64) NOT NULL,
    `position` INTEGER NOT NULL,
    `note` LONGTEXT NOT NULL,
    `created_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`id`),
    KEY `idx_bookmarks_episode` (`episode_id`),
    KEY `idx_bookmarks_user_episode` (`user_id`, `episode_id`),
    CONSTRAINT `bookmarks_position_check` CHECK (`position` >= 0)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `episode_triages` (
    `user_id` VARCHAR(64) NOT NULL,
    `episode_id` VARCHAR(64) NOT NULL,
    `status` VARCHAR(255) NOT NULL,
    `updated_at` DATETIME(6) NOT NULL,
    `position` INTEGER,
    PRIMARY KEY (`user_id`, `episode_id`),
    KEY `idx_episode_triages_episode` (`episode_id`),
    KEY `idx_episode_triages_user_status` (`user_id`, `status`),
    CONSTRAINT `episode_triages_status_check` CHECK (`status` IN ('queued', 'archived', 'dismissed'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `events` (
    `seq` BIGINT NOT NULL AUTO_INCREMENT,
    `id` VARCHAR(64) NOT NULL,
    `event_type` VARCHAR(255) NOT NULL,
    `event_version` INTEGER NOT NULL,
    `aggregate_id` VARCHAR(255) NOT NULL,
    `payload` LONGTEXT NOT NULL,
    `occurred_at` DATETIME(6) NOT NULL,
    `correlation_id` LONGTEXT,
    PRIMARY KEY (`seq`),
    UNIQUE KEY `events_id_key` (`id`),
    KEY `idx_events_aggregate` (`aggregate_id`, `seq`),
    KEY `idx_events_type` (`event_type`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `event_deliveries` (
    `event_seq` BIGINT NOT NULL,
    `handler` VARCHAR(255) NOT NULL,
    `status` VARCHAR(255) DEFAULT 'pending' NOT NULL,
    `attempts` INTEGER DEFAULT 0 NOT NULL,
    `next_attempt_at` DATETIME(6) NOT NULL,
    `locked_until` DATETIME(6),
    `last_error` LONGTEXT,
    `updated_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`event_seq`, `handler`),
    KEY `idx_event_deliveries_due` (`status`, `next_attempt_at`),
    CONSTRAINT `event_deliveries_event_seq_fkey` FOREIGN KEY (`event_seq`) REFERENCES `events` (`seq`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `invites` (
    `id` VARCHAR(255) NOT NULL,
    `role` LONGTEXT NOT NULL,
    `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `accepted_at` DATETIME(6),
    `explicit_consent` BOOLEAN DEFAULT FALSE NOT NULL,
    `expires_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`id`),
    CONSTRAINT `invites_role_check` CHECK (`role` IN ('admin', 'uploader', 'user'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `login_sessions` (
    `token_hash` VARCHAR(255) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `created_at` DATETIME(6) NOT NULL,
    `last_used_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`token_hash`),
    KEY `login_sessions_user_idx` (`user_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `notification_channels` (
    `id` VARCHAR(64) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `kind` LONGTEXT NOT NULL,
    `config` LONGTEXT NOT NULL,
    `link_base_url` LONGTEXT,
    `enabled` BOOLEAN DEFAULT TRUE NOT NULL,
    `on_new_episode` BOOLEAN DEFAULT TRUE NOT NULL,
    `on_download_failed` BOOLEAN DEFAULT TRUE NOT NULL,
    `created_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `notifications` (
    `type_of_message` LONGTEXT NOT NULL,
    `message` LONGTEXT NOT NULL,
    `created_at` VARCHAR(255) NOT NULL,
    `status` VARCHAR(255) NOT NULL,
    `id` VARCHAR(64) NOT NULL,
    `episode_id` LONGTEXT,
    `podcast_id` LONGTEXT,
    `detail` LONGTEXT,
    PRIMARY KEY (`id`),
    KEY `notifications_status_created_at` (`status`, `created_at`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `playlists` (
    `id` VARCHAR(64) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `user_id` LONGTEXT NOT NULL,
    `rules` LONGTEXT,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `settings` (
    `auto_download` BOOLEAN DEFAULT TRUE NOT NULL,
    `auto_update` BOOLEAN DEFAULT TRUE NOT NULL,
    `auto_cleanup` BOOLEAN DEFAULT FALSE NOT NULL,
    `auto_cleanup_days` INTEGER DEFAULT -1 NOT NULL,
    `podcast_prefill` INTEGER DEFAULT 5 NOT NULL,
    `replace_invalid_characters` BOOLEAN DEFAULT TRUE NOT NULL,
    `use_existing_filename` BOOLEAN DEFAULT FALSE NOT NULL,
    `replacement_strategy` LONGTEXT DEFAULT ('replace-with-dash-and-underscore') NOT NULL,
    `episode_format` LONGTEXT DEFAULT ('{}') NOT NULL,
    `podcast_format` LONGTEXT DEFAULT ('{}') NOT NULL,
    `direct_paths` BOOLEAN DEFAULT FALSE NOT NULL,
    `auto_transcode_opus` BOOLEAN DEFAULT FALSE NOT NULL,
    `use_one_cover_for_all_episodes` BOOLEAN DEFAULT FALSE NOT NULL,
    `id` VARCHAR(64) NOT NULL,
    `max_parallel_downloads` INTEGER DEFAULT 3 NOT NULL,
    `sponsorblock_enabled` BOOLEAN DEFAULT TRUE NOT NULL,
    `nfo_format` LONGTEXT DEFAULT ('off') NOT NULL,
    `cover_filename` LONGTEXT DEFAULT ('image') NOT NULL,
    `episode_numbering` BOOLEAN DEFAULT FALSE NOT NULL,
    `polling_interval` INTEGER,
    `normalize_loudness` BOOLEAN DEFAULT FALSE NOT NULL,
    `first_episode_number` INTEGER DEFAULT 0 NOT NULL,
    PRIMARY KEY (`id`),
    CONSTRAINT `settings_replacement_strategy_check` CHECK (`replacement_strategy` IN ('replace-with-dash-and-underscore', 'remove', 'replace-with-dash'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `transcription_settings` (
    `id` INTEGER NOT NULL,
    `base_url` LONGTEXT,
    `api_key` LONGTEXT,
    `model` LONGTEXT,
    `timeout_seconds` INTEGER,
    PRIMARY KEY (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `user_totp` (
    `user_id` VARCHAR(64) NOT NULL,
    `secret` LONGTEXT NOT NULL,
    `enabled` BOOLEAN DEFAULT FALSE NOT NULL,
    `last_used_step` BIGINT DEFAULT 0 NOT NULL,
    `recovery_codes` LONGTEXT DEFAULT ('') NOT NULL,
    `created_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`user_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `users` (
    `username` VARCHAR(255) NOT NULL,
    `role` LONGTEXT NOT NULL,
    `password` VARCHAR(255),
    `explicit_consent` BOOLEAN DEFAULT FALSE NOT NULL,
    `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `api_key` VARCHAR(255),
    `country` LONGTEXT,
    `language` LONGTEXT,
    `id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `users_username_key` (`username`),
    KEY `users_api_key_idx` (`api_key`),
    CONSTRAINT `users_role_check` CHECK (`role` IN ('admin', 'uploader', 'user'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `device_sync_groups` (
    `group_id` INTEGER NOT NULL,
    `device_id` VARCHAR(255) NOT NULL,
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `device_sync_groups_user_id_device_id_key` (`user_id`, `device_id`),
    CONSTRAINT `fk_device_sync_groups_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `devices` (
    `deviceid` VARCHAR(255) NOT NULL,
    `kind` LONGTEXT NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `chromecast_uuid` VARCHAR(255),
    `agent_id` VARCHAR(255),
    `last_seen_at` DATETIME(6),
    `ip` LONGTEXT,
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `base_url` LONGTEXT,
    PRIMARY KEY (`id`),
    KEY `idx_devices` (`name`),
    KEY `idx_devices_agent_id` (`agent_id`),
    KEY `idx_devices_chromecast_uuid` (`chromecast_uuid`),
    CONSTRAINT `fk_devices_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `episodes` (
    `device` VARCHAR(255) NOT NULL,
    `podcast` LONGTEXT NOT NULL,
    `episode` LONGTEXT NOT NULL,
    `timestamp` DATETIME(6) NOT NULL,
    `guid` LONGTEXT,
    `action` VARCHAR(255) NOT NULL,
    `started` INTEGER,
    `position` INTEGER,
    `total` INTEGER,
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `podcast_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`podcast`, 256))) STORED,
    `episode_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`episode`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `episodes_user_id_device_podcast_episode_timestamp_key` (`user_id`, `device`, `podcast_hash`, `episode_hash`, `timestamp`),
    KEY `idx_episodes_episode` (`episode`(191)),
    KEY `idx_episodes_podcast` (`podcast`(191)),
    KEY `idx_episodes_user_episode_time` (`user_id`, `episode`(191), `timestamp`),
    KEY `idx_episodes_user_guid_time` (`user_id`, `guid`(191), `timestamp`),
    KEY `idx_episodes_user_time` (`user_id`, `timestamp`),
    CONSTRAINT `fk_episodes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `filters` (
    `title` LONGTEXT,
    `ascending` BOOLEAN DEFAULT FALSE NOT NULL,
    `filter` LONGTEXT,
    `only_favored` BOOLEAN DEFAULT TRUE NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`user_id`),
    CONSTRAINT `fk_filters_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `filters_filter_check` CHECK (`filter` IN ('PublishedDate', 'Title'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `gpodder_settings` (
    `scope` VARCHAR(255) NOT NULL,
    `scope_id` LONGTEXT,
    `data` LONGTEXT DEFAULT ('{}') NOT NULL,
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `scope_id_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`scope_id`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `gpodder_settings_user_id_scope_scope_id_key` (`user_id`, `scope`, `scope_id_hash`),
    CONSTRAINT `fk_gpodder_settings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `podcasts` (
    `name` LONGTEXT NOT NULL,
    `directory_id` LONGTEXT NOT NULL,
    `rssfeed` LONGTEXT NOT NULL,
    `image_url` LONGTEXT NOT NULL,
    `summary` LONGTEXT,
    `language` LONGTEXT,
    `explicit` LONGTEXT,
    `keywords` LONGTEXT,
    `last_build_date` LONGTEXT,
    `author` LONGTEXT,
    `active` BOOLEAN DEFAULT TRUE NOT NULL,
    `original_image_url` LONGTEXT DEFAULT ('') NOT NULL,
    `directory_name` LONGTEXT DEFAULT ('') NOT NULL,
    `download_location` LONGTEXT,
    `guid` LONGTEXT,
    `id` VARCHAR(64) NOT NULL,
    `legacy_id` BIGINT,
    `added_by` VARCHAR(64),
    `guid_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`guid`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `podcasts_legacy_id_key` (`legacy_id`),
    UNIQUE KEY `unique_guid` (`guid_hash`),
    KEY `idx_podcasts_name` (`name`(191)),
    KEY `idx_podcasts_rssfeed` (`rssfeed`(191)),
    CONSTRAINT `podcasts_added_by_fkey` FOREIGN KEY (`added_by`) REFERENCES `users` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `favorites` (
    `favored` BOOLEAN DEFAULT FALSE NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `podcast_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`user_id`, `podcast_id`),
    CONSTRAINT `favorites_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_favorites_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `feed_checks` (
    `podcast_id` VARCHAR(64) NOT NULL,
    `last_checked_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`podcast_id`),
    CONSTRAINT `feed_checks_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `former_feed_urls` (
    `feed_url` LONGTEXT NOT NULL,
    `podcast_id` VARCHAR(64) NOT NULL,
    `feed_url_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`feed_url`, 256))) STORED,
    UNIQUE KEY `former_feed_urls_pkey` (`feed_url_hash`),
    KEY `idx_former_feed_urls_podcast` (`podcast_id`),
    CONSTRAINT `former_feed_urls_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `marked_ads` (
    `id` VARCHAR(64) NOT NULL,
    `podcast_id` VARCHAR(64) NOT NULL,
    `text` LONGTEXT NOT NULL,
    `created_at` DATETIME(6) NOT NULL,
    PRIMARY KEY (`id`),
    KEY `idx_marked_ads_podcast` (`podcast_id`),
    CONSTRAINT `marked_ads_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `podcast_episodes` (
    `episode_id` VARCHAR(255) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `url` LONGTEXT NOT NULL,
    `date_of_recording` VARCHAR(255) NOT NULL,
    `image_url` LONGTEXT NOT NULL,
    `total_time` INTEGER DEFAULT 0 NOT NULL,
    `description` LONGTEXT DEFAULT ('') NOT NULL,
    `guid` LONGTEXT DEFAULT ('') NOT NULL,
    `episode_numbering_processed` BOOLEAN DEFAULT FALSE NOT NULL,
    `id` VARCHAR(64) NOT NULL,
    `legacy_id` BIGINT,
    `podcast_id` VARCHAR(64) NOT NULL,
    `youtube_video_id` LONGTEXT,
    `media_type` LONGTEXT,
    `hidden_reason` VARCHAR(255),
    PRIMARY KEY (`id`),
    UNIQUE KEY `podcast_episodes_legacy_id_key` (`legacy_id`),
    KEY `idx_podcast_episodes_date` (`date_of_recording`, `hidden_reason`),
    KEY `idx_podcast_episodes_episode_id` (`episode_id`),
    KEY `idx_podcast_episodes_guid` (`guid`(191)),
    KEY `idx_podcast_episodes_podcast_date` (`podcast_id`, `date_of_recording`, `hidden_reason`),
    KEY `idx_podcast_episodes_url` (`url`(191)),
    CONSTRAINT `podcast_episodes_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `episode_files` (
    `episode_id` VARCHAR(64) NOT NULL,
    `download_time` DATETIME(6),
    `file_episode_path` LONGTEXT,
    `file_image_path` LONGTEXT,
    `download_location` VARCHAR(255),
    `deleted` BOOLEAN DEFAULT FALSE NOT NULL,
    PRIMARY KEY (`episode_id`),
    KEY `idx_episode_files_downloaded` (`download_location`),
    KEY `idx_episode_files_episode_path` (`file_episode_path`(191)),
    KEY `idx_episode_files_image_path` (`file_image_path`(191)),
    CONSTRAINT `episode_files_episode_id_fkey` FOREIGN KEY (`episode_id`) REFERENCES `podcast_episodes` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `episode_sponsor_segments` (
    `id` VARCHAR(64) NOT NULL,
    `episode_id` VARCHAR(64) NOT NULL,
    `uuid` VARCHAR(255) NOT NULL,
    `category` LONGTEXT NOT NULL,
    `action_type` LONGTEXT NOT NULL,
    `start_ms` BIGINT NOT NULL,
    `end_ms` BIGINT NOT NULL,
    `votes` INTEGER DEFAULT 0 NOT NULL,
    `locked` BOOLEAN DEFAULT FALSE NOT NULL,
    `duration_mismatch` BOOLEAN DEFAULT FALSE NOT NULL,
    `fetched_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_episode_sponsor_segments_episode_uuid` (`episode_id`, `uuid`),
    CONSTRAINT `episode_sponsor_segments_episode_id_fkey` FOREIGN KEY (`episode_id`) REFERENCES `podcast_episodes` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `favorite_podcast_episodes` (
    `favorite` BOOLEAN DEFAULT FALSE NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `episode_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`user_id`, `episode_id`),
    KEY `idx_favorite_podcast_episodes_episode` (`episode_id`),
    CONSTRAINT `favorite_podcast_episodes_episode_id_fkey` FOREIGN KEY (`episode_id`) REFERENCES `podcast_episodes` (`id`),
    CONSTRAINT `fk_fpe_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `listening_events` (
    `device` LONGTEXT NOT NULL,
    `podcast_episode_id` VARCHAR(255) NOT NULL,
    `delta_seconds` INTEGER NOT NULL,
    `start_position` INTEGER NOT NULL,
    `end_position` INTEGER NOT NULL,
    `listened_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `podcast_id` VARCHAR(64) NOT NULL,
    `podcast_episode_db_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`id`),
    KEY `idx_listening_events_episode_db_id` (`podcast_episode_db_id`),
    KEY `idx_listening_events_user_id_episode` (`user_id`, `podcast_episode_id`),
    KEY `idx_listening_events_user_id_podcast` (`user_id`, `podcast_id`),
    KEY `idx_listening_events_user_id_time` (`user_id`, `listened_at`),
    CONSTRAINT `fk_listening_events_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `listening_events_podcast_episode_db_id_fkey` FOREIGN KEY (`podcast_episode_db_id`) REFERENCES `podcast_episodes` (`id`) ON DELETE CASCADE,
    CONSTRAINT `listening_events_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `playlist_items` (
    `playlist_id` VARCHAR(64) NOT NULL,
    `position` INTEGER NOT NULL,
    `episode` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`playlist_id`, `episode`),
    KEY `idx_playlist_items_episode` (`episode`),
    CONSTRAINT `playlist_items_episode_fkey` FOREIGN KEY (`episode`) REFERENCES `podcast_episodes` (`id`),
    CONSTRAINT `playlist_items_playlist_id_fkey` FOREIGN KEY (`playlist_id`) REFERENCES `playlists` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `podcast_episode_chapters` (
    `id` VARCHAR(64) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `start_time` INTEGER NOT NULL,
    `end_time` INTEGER NOT NULL,
    `href` LONGTEXT,
    `image` LONGTEXT,
    `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `episode_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_podcast_episode_chapters_episode_start` (`episode_id`, `start_time`),
    CONSTRAINT `podcast_episode_chapters_episode_id_fkey` FOREIGN KEY (`episode_id`) REFERENCES `podcast_episodes` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `podcast_episode_transcripts` (
    `id` VARCHAR(64) NOT NULL,
    `episode_id` VARCHAR(64) NOT NULL,
    `source` LONGTEXT NOT NULL,
    `original_url` LONGTEXT,
    `file_path` LONGTEXT,
    `mime_type` LONGTEXT NOT NULL,
    `language` LONGTEXT,
    `is_preferred` BOOLEAN DEFAULT FALSE NOT NULL,
    `status` LONGTEXT DEFAULT ('pending') NOT NULL,
    `error` LONGTEXT,
    `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `original_url_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`original_url`, 256))) STORED,
    `generated_once` INTEGER GENERATED ALWAYS AS (CASE WHEN `source` = 'generated' THEN 1 END) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_transcripts_episode_url` (`episode_id`, `original_url_hash`),
    UNIQUE KEY `uq_transcripts_episode_generated` (`episode_id`, `generated_once`),
    CONSTRAINT `podcast_episode_transcripts_episode_id_fkey` FOREIGN KEY (`episode_id`) REFERENCES `podcast_episodes` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `podcast_episode_transcript_segments` (
    `id` VARCHAR(64) NOT NULL,
    `transcript_id` VARCHAR(64) NOT NULL,
    `idx` INTEGER NOT NULL,
    `start_ms` INTEGER,
    `end_ms` INTEGER,
    `speaker` LONGTEXT,
    `text` LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    PRIMARY KEY (`id`),
    KEY `idx_segments_transcript` (`transcript_id`),
    FULLTEXT KEY `idx_segments_fts` (`text`),
    CONSTRAINT `podcast_episode_transcript_segments_transcript_id_fkey` FOREIGN KEY (`transcript_id`) REFERENCES `podcast_episode_transcripts` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `podcast_settings` (
    `episode_numbering` BOOLEAN DEFAULT FALSE NOT NULL,
    `auto_download` BOOLEAN DEFAULT FALSE NOT NULL,
    `auto_update` BOOLEAN DEFAULT TRUE NOT NULL,
    `auto_cleanup` BOOLEAN DEFAULT FALSE NOT NULL,
    `auto_cleanup_days` INTEGER DEFAULT -1 NOT NULL,
    `replace_invalid_characters` BOOLEAN DEFAULT TRUE NOT NULL,
    `use_existing_filename` BOOLEAN DEFAULT FALSE NOT NULL,
    `replacement_strategy` LONGTEXT DEFAULT ('replace-with-dash-and-underscore') NOT NULL,
    `episode_format` LONGTEXT DEFAULT ('{}') NOT NULL,
    `podcast_format` LONGTEXT DEFAULT ('{}') NOT NULL,
    `direct_paths` BOOLEAN DEFAULT FALSE NOT NULL,
    `activated` BOOLEAN DEFAULT FALSE NOT NULL,
    `podcast_prefill` INTEGER DEFAULT 0 NOT NULL,
    `use_one_cover_for_all_episodes` BOOLEAN DEFAULT FALSE NOT NULL,
    `podcast_id` VARCHAR(64) NOT NULL,
    `nfo_format` LONGTEXT DEFAULT ('off') NOT NULL,
    `cover_filename` LONGTEXT DEFAULT ('image') NOT NULL,
    `auto_transcribe` BOOLEAN DEFAULT FALSE NOT NULL,
    `polling_interval` INTEGER,
    `min_duration_seconds` INTEGER,
    `max_duration_seconds` INTEGER,
    `download_quality` LONGTEXT DEFAULT ('audio') NOT NULL,
    `first_episode_number` INTEGER,
    PRIMARY KEY (`podcast_id`),
    CONSTRAINT `podcast_settings_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`) ON DELETE CASCADE,
    CONSTRAINT `podcast_settings_replacement_strategy_check` CHECK (`replacement_strategy` IN ('replace-with-dash-and-underscore', 'remove', 'replace-with-dash'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `sessions` (
    `username` VARCHAR(255) NOT NULL,
    `session_id` VARCHAR(255) NOT NULL,
    `expires` DATETIME(6) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`user_id`, `session_id`),
    CONSTRAINT `fk_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `sponsorblock_user_settings` (
    `user_id` VARCHAR(64) NOT NULL,
    `enabled` BOOLEAN DEFAULT TRUE NOT NULL,
    `skip_sponsor` BOOLEAN DEFAULT TRUE NOT NULL,
    `skip_selfpromo` BOOLEAN DEFAULT TRUE NOT NULL,
    `skip_interaction` BOOLEAN DEFAULT FALSE NOT NULL,
    `skip_intro` BOOLEAN DEFAULT FALSE NOT NULL,
    `skip_outro` BOOLEAN DEFAULT FALSE NOT NULL,
    `skip_preview` BOOLEAN DEFAULT FALSE NOT NULL,
    `skip_filler` BOOLEAN DEFAULT FALSE NOT NULL,
    `skip_music_offtopic` BOOLEAN DEFAULT FALSE NOT NULL,
    `skip_detected_ads` BOOLEAN DEFAULT TRUE NOT NULL,
    PRIMARY KEY (`user_id`),
    CONSTRAINT `sponsorblock_user_settings_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `subscriptions` (
    `device` VARCHAR(255) NOT NULL,
    `podcast` LONGTEXT NOT NULL,
    `created` DATETIME(6) NOT NULL,
    `deleted` DATETIME(6),
    `id` VARCHAR(64) NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `podcast_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`podcast`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `subscriptions_user_id_device_podcast_key` (`user_id`, `device`, `podcast_hash`),
    KEY `idx_subscriptions_device` (`device`),
    CONSTRAINT `fk_subscriptions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `tags` (
    `id` VARCHAR(64) NOT NULL,
    `name` LONGTEXT NOT NULL,
    `description` LONGTEXT,
    `created_at` DATETIME(6) NOT NULL,
    `color` LONGTEXT NOT NULL,
    `user_id` VARCHAR(64) NOT NULL,
    `name_hash` BINARY(32) GENERATED ALWAYS AS (UNHEX(SHA2(`name`, 256))) STORED,
    PRIMARY KEY (`id`),
    UNIQUE KEY `tags_name_user_id_key` (`name_hash`, `user_id`),
    KEY `idx_tags_user_id` (`user_id`),
    CONSTRAINT `fk_tags_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `tags_podcasts` (
    `tag_id` VARCHAR(64) NOT NULL,
    `podcast_id` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`tag_id`, `podcast_id`),
    CONSTRAINT `tags_podcasts_podcast_id_fkey` FOREIGN KEY (`podcast_id`) REFERENCES `podcasts` (`id`),
    CONSTRAINT `tags_podcasts_tag_id_fkey` FOREIGN KEY (`tag_id`) REFERENCES `tags` (`id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `transcription_jobs` (
    `id` VARCHAR(64) NOT NULL,
    `episode_id` VARCHAR(64) NOT NULL,
    `status` LONGTEXT DEFAULT ('pending') NOT NULL,
    `attempts` INTEGER DEFAULT 0 NOT NULL,
    `error` LONGTEXT,
    `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `transcription_jobs_episode_id_key` (`episode_id`),
    CONSTRAINT `transcription_jobs_episode_id_fkey` FOREIGN KEY (`episode_id`) REFERENCES `podcast_episodes` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin;
