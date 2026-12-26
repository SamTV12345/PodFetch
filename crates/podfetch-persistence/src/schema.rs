// @generated automatically by Diesel CLI.

diesel::table! {
    device_sync_groups (id) {
        id -> Text,
        user_id -> Text,
        group_id -> Integer,
        device_id -> Text,
    }
}

diesel::table! {
    devices (id) {
        id -> Text,
        deviceid -> Text,
        kind -> Text,
        name -> Text,
        user_id -> Text,
        chromecast_uuid -> Nullable<Text>,
        agent_id -> Nullable<Text>,
        last_seen_at -> Nullable<Timestamp>,
        ip -> Nullable<Text>,
        base_url -> Nullable<Text>,
    }
}

diesel::table! {
    episodes (id) {
        id -> Text,
        user_id -> Text,
        device -> Text,
        podcast -> Text,
        episode -> Text,
        timestamp -> Timestamp,
        guid -> Nullable<Text>,
        action -> Text,
        started -> Nullable<Integer>,
        position -> Nullable<Integer>,
        total -> Nullable<Integer>,
    }
}

diesel::table! {
    favorite_podcast_episodes (user_id, episode_id) {
        user_id -> Text,
        episode_id -> Text,
        favorite -> Bool,
    }
}

diesel::table! {
    favorites (user_id, podcast_id) {
        user_id -> Text,
        podcast_id -> Text,
        favored -> Bool,
    }
}

diesel::table! {
    filters (user_id) {
        user_id -> Text,
        title -> Nullable<Text>,
        ascending -> Bool,
        filter -> Nullable<Text>,
        only_favored -> Bool,
    }
}

diesel::table! {
    gpodder_settings (id) {
        id -> Text,
        user_id -> Text,
        scope -> Text,
        scope_id -> Nullable<Text>,
        data -> Text,
    }
}

diesel::table! {
    invites (id) {
        id -> Text,
        role -> Text,
        created_at -> Timestamp,
        accepted_at -> Nullable<Timestamp>,
        explicit_consent -> Bool,
        expires_at -> Timestamp,
    }
}

diesel::table! {
    notifications (id) {
        id -> Text,
        type_of_message -> Text,
        message -> Text,
        created_at -> Text,
        status -> Text,
    }
}

diesel::table! {
    listening_events (id) {
        id -> Text,
        user_id -> Text,
        device -> Text,
        podcast_episode_id -> Text,
        podcast_id -> Text,
        podcast_episode_db_id -> Text,
        delta_seconds -> Integer,
        start_position -> Integer,
        end_position -> Integer,
        listened_at -> Timestamp,
    }
}

diesel::table! {
    playlist_items (playlist_id, episode) {
        playlist_id -> Text,
        episode -> Text,
        position -> Integer,
    }
}

diesel::table! {
    playlists (id) {
        id -> Text,
        name -> Text,
        user_id -> Text,
        rules -> Nullable<Text>,
    }
}

diesel::table! {
    podcast_episode_chapters (id) {
        id -> Text,
        episode_id -> Text,
        title -> Text,
        start_time -> Integer,
        end_time -> Integer,
        href -> Nullable<Text>,
        image -> Nullable<Text>,
        created_at -> Timestamp,
        updated_at -> Timestamp,
    }
}

diesel::table! {
    podcast_episodes (id) {
        id -> Text,
        legacy_id -> Nullable<BigInt>,
        podcast_id -> Text,
        episode_id -> Text,
        name -> Text,
        url -> Text,
        date_of_recording -> Text,
        image_url -> Text,
        total_time -> Integer,
        description -> Text,
        guid -> Text,
        episode_numbering_processed -> Bool,
        youtube_video_id -> Nullable<Text>,
        media_type -> Nullable<Text>,
        hidden_reason -> Nullable<Text>,
    }
}

diesel::table! {
    episode_files (episode_id) {
        episode_id -> Text,
        download_time -> Nullable<Timestamp>,
        file_episode_path -> Nullable<Text>,
        file_image_path -> Nullable<Text>,
        download_location -> Nullable<Text>,
        deleted -> Bool,
    }
}

diesel::table! {
    podcast_settings (podcast_id) {
        podcast_id -> Text,
        episode_numbering -> Bool,
        auto_download -> Bool,
        auto_update -> Bool,
        auto_cleanup -> Bool,
        auto_cleanup_days -> Integer,
        replace_invalid_characters -> Bool,
        use_existing_filename -> Bool,
        replacement_strategy -> Text,
        episode_format -> Text,
        podcast_format -> Text,
        direct_paths -> Bool,
        activated -> Bool,
        podcast_prefill -> Integer,
        use_one_cover_for_all_episodes -> Bool,
        auto_transcribe -> Bool,
        download_quality -> Text,
        polling_interval -> Nullable<Integer>,
        first_episode_number -> Nullable<Integer>,
        min_duration_seconds -> Nullable<Integer>,
        max_duration_seconds -> Nullable<Integer>,
    }
}

diesel::table! {
    podcasts (id) {
        id -> Text,
        legacy_id -> Nullable<BigInt>,
        name -> Text,
        directory_id -> Text,
        rssfeed -> Text,
        image_url -> Text,
        summary -> Nullable<Text>,
        language -> Nullable<Text>,
        explicit -> Nullable<Text>,
        keywords -> Nullable<Text>,
        last_build_date -> Nullable<Text>,
        author -> Nullable<Text>,
        active -> Bool,
        original_image_url -> Text,
        directory_name -> Text,
        download_location -> Nullable<Text>,
        guid -> Nullable<Text>,
        added_by -> Nullable<Text>,
    }
}

diesel::table! {
    sessions (user_id, session_id) {
        username -> Text,
        user_id -> Text,
        session_id -> Text,
        expires -> Timestamp,
    }
}

diesel::table! {
    settings (id) {
        id -> Text,
        episode_numbering -> Bool,
        auto_download -> Bool,
        auto_update -> Bool,
        auto_cleanup -> Bool,
        auto_cleanup_days -> Integer,
        podcast_prefill -> Integer,
        replace_invalid_characters -> Bool,
        use_existing_filename -> Bool,
        replacement_strategy -> Text,
        episode_format -> Text,
        podcast_format -> Text,
        direct_paths -> Bool,
        auto_transcode_opus -> Bool,
        use_one_cover_for_all_episodes -> Bool,
        max_parallel_downloads -> Integer,
        sponsorblock_enabled -> Bool,
    }
}

diesel::table! {
    subscriptions (id) {
        id -> Text,
        user_id -> Text,
        device -> Text,
        podcast -> Text,
        created -> Timestamp,
        deleted -> Nullable<Timestamp>,
    }
}

diesel::table! {
    tags (id) {
        id -> Text,
        name -> Text,
        user_id -> Text,
        description -> Nullable<Text>,
        created_at -> Timestamp,
        color -> Text,
    }
}

diesel::table! {
    tags_podcasts (tag_id, podcast_id) {
        tag_id -> Text,
        podcast_id -> Text,
    }
}

diesel::table! {
    users (id) {
        id -> Text,
        username -> Text,
        role -> Text,
        password -> Nullable<Text>,
        explicit_consent -> Bool,
        created_at -> Timestamp,
        api_key -> Nullable<Text>,
        country -> Nullable<Text>,
        language -> Nullable<Text>,
    }
}

diesel::table! {
    episode_sponsor_segments (id) {
        id -> Text,
        episode_id -> Text,
        uuid -> Text,
        category -> Text,
        action_type -> Text,
        start_ms -> BigInt,
        end_ms -> BigInt,
        votes -> Integer,
        locked -> Bool,
        duration_mismatch -> Bool,
        fetched_at -> Timestamp,
    }
}

diesel::table! {
    sponsorblock_user_settings (user_id) {
        user_id -> Text,
        enabled -> Bool,
        skip_sponsor -> Bool,
        skip_selfpromo -> Bool,
        skip_interaction -> Bool,
        skip_intro -> Bool,
        skip_outro -> Bool,
        skip_preview -> Bool,
        skip_filler -> Bool,
        skip_music_offtopic -> Bool,
        skip_detected_ads -> Bool,
    }
}

diesel::joinable!(episode_sponsor_segments -> podcast_episodes (episode_id));
diesel::joinable!(favorite_podcast_episodes -> podcast_episodes (episode_id));
diesel::joinable!(listening_events -> podcast_episodes (podcast_episode_db_id));
diesel::joinable!(listening_events -> podcasts (podcast_id));
diesel::joinable!(favorites -> podcasts (podcast_id));
diesel::joinable!(playlist_items -> playlists (playlist_id));
diesel::joinable!(playlist_items -> podcast_episodes (episode));
diesel::joinable!(podcast_episode_chapters -> podcast_episodes (episode_id));
diesel::joinable!(podcast_episodes -> podcasts (podcast_id));
diesel::joinable!(tags_podcasts -> podcasts (podcast_id));
diesel::joinable!(tags_podcasts -> tags (tag_id));

diesel::joinable!(episode_files -> podcast_episodes (episode_id));

diesel::allow_tables_to_appear_in_same_query!(
    episode_files,
    device_sync_groups,
    devices,
    episode_sponsor_segments,
    episodes,
    favorite_podcast_episodes,
    favorites,
    filters,
    gpodder_settings,
    invites,
    listening_events,
    notifications,
    playlist_items,
    playlists,
    podcast_episode_chapters,
    podcast_episodes,
    podcast_settings,
    podcasts,
    sessions,
    settings,
    sponsorblock_user_settings,
    subscriptions,
    tags,
    tags_podcasts,
    users,
);
