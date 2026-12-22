//! Lists that combine catalog and library data (API composition).

#[cfg(test)]
mod tests {

    use crate::test_support::tests::handle_test_startup;
    use crate::test_support::tests::test_database as database;
    use common_infrastructure::config::EnvironmentService;
    use podfetch_catalog::domain::ordering::{OrderCriteria, OrderOption};
    use podfetch_identity::api::Principal;
    use podfetch_identity::persistence::adapters::UserAdminRepositoryImpl;
    use podfetch_identity::services::user_auth::service::UserAuthService;
    use std::sync::Arc;
    use uuid::Uuid;

    fn create_user(name: &str) -> Principal {
        let user = UserAuthService::new(
            Arc::new(UserAdminRepositoryImpl::new(database())),
            Arc::new(EnvironmentService::for_tests()),
        )
        .create_user(name.to_string(), "user".to_string(), None, false)
        .unwrap();
        Principal::from(&user)
    }

    fn podcast(name: &str) -> Uuid {
        let created = crate::test_support::tests::app_state()
            .podcasts
            .add_podcast_to_database(
                name,
                &format!("dir-{name}"),
                &format!("https://example.com/{name}.xml"),
                "image.png",
                name,
            )
            .unwrap();
        Uuid::parse_str(&created.id).unwrap()
    }

    fn names(podcasts: &[crate::podcast::PodcastDto]) -> Vec<&str> {
        podcasts.iter().map(|p| p.name.as_str()).collect()
    }

    /// Only podcasts the user currently favors, in the requested order.
    /// Before the split this list came back sorted by id and still
    /// contained podcasts whose favorite had been removed.
    #[tokio::test]
    async fn favored_search_keeps_order_and_skips_removed_favorites() {
        let _ts = handle_test_startup().await;
        let user = create_user("library_reader");
        let alpha = podcast("Alpha");
        let bravo = podcast("Bravo");
        let charlie = podcast("Charlie");
        let delta = podcast("Delta");
        for id in [alpha, bravo, charlie, delta] {
            crate::test_support::tests::app_state()
                .podcasts
                .update_favor_podcast(
                    &crate::test_support::tests::app_state().event_bus,
                    id,
                    true,
                    user.id.into(),
                )
                .unwrap();
        }
        crate::test_support::tests::app_state()
            .podcasts
            .update_favor_podcast(
                &crate::test_support::tests::app_state().event_bus,
                bravo,
                false,
                user.id.into(),
            )
            .unwrap();

        let desc = crate::test_support::tests::app_state()
            .podcasts
            .search_podcasts_favored(
                OrderCriteria::Desc,
                None,
                OrderOption::Title,
                user.id.into(),
                None,
                None,
                "http://localhost",
            )
            .unwrap();
        assert_eq!(names(&desc), ["Delta", "Charlie", "Alpha"]);
        assert!(desc.iter().all(|p| p.favorites));
    }

    /// The full list carries each user's own favorite flag and tags.
    #[tokio::test]
    async fn search_combines_favorites_and_tags_of_the_requesting_user() {
        let _ts = handle_test_startup().await;
        let reader = create_user("library_reader");
        let other = create_user("library_other");
        let alpha = podcast("Alpha");
        let bravo = podcast("Bravo");
        crate::test_support::tests::app_state()
            .podcasts
            .update_favor_podcast(
                &crate::test_support::tests::app_state().event_bus,
                alpha,
                true,
                reader.id.into(),
            )
            .unwrap();
        crate::test_support::tests::app_state()
            .podcasts
            .update_favor_podcast(
                &crate::test_support::tests::app_state().event_bus,
                bravo,
                true,
                other.id.into(),
            )
            .unwrap();
        let tags = crate::test_support::tests::app_state().tag_service;
        let news = tags
            .create_tag(reader.id.into(), "News".into(), None, "Red".into())
            .unwrap();
        tags.add_podcast_to_tag(reader.id.into(), &news.id, bravo)
            .unwrap();
        let foreign = tags
            .create_tag(other.id.into(), "Foreign".into(), None, "Blue".into())
            .unwrap();
        tags.add_podcast_to_tag(other.id.into(), &foreign.id, alpha)
            .unwrap();

        let all = crate::test_support::tests::app_state()
            .podcasts
            .search_podcasts(
                OrderCriteria::Asc,
                None,
                OrderOption::Title,
                None,
                &reader,
                None,
                "http://localhost",
            )
            .unwrap();
        assert_eq!(names(&all), ["Alpha", "Bravo"]);
        assert!(all[0].favorites, "reader favors Alpha");
        assert!(!all[1].favorites, "Bravo is only favored by someone else");
        assert!(all[0].tags.is_empty(), "other users' tags stay hidden");
        assert_eq!(all[1].tags.len(), 1);
        assert_eq!(all[1].tags[0].name, "News");

        let tagged = crate::test_support::tests::app_state()
            .podcasts
            .search_podcasts(
                OrderCriteria::Asc,
                Some("b".into()),
                OrderOption::Title,
                Some(news.id.clone()),
                &reader,
                None,
                "http://localhost",
            )
            .unwrap();
        assert_eq!(names(&tagged), ["Bravo"]);
    }

    fn episode(podcast_id: Uuid) -> Uuid {
        use diesel::{ExpressionMethods, RunQueryDsl};
        use podfetch_persistence::schema::podcast_episodes::dsl as pe;
        let id = Uuid::new_v4();
        diesel::insert_into(pe::podcast_episodes)
            .values((
                pe::id.eq(id.to_string()),
                pe::podcast_id.eq(podcast_id.to_string()),
                pe::episode_id.eq(format!("feed-{id}")),
                pe::name.eq("Episode"),
                pe::url.eq("https://example.com/episode.mp3"),
                pe::date_of_recording.eq("2026-03-01T00:00:00Z"),
                pe::image_url.eq("image.png"),
                pe::total_time.eq(1800),
                pe::description.eq(""),
                pe::guid.eq(format!("guid-{id}")),
                pe::episode_numbering_processed.eq(false),
            ))
            .execute(&mut crate::test_support::tests::test_connection())
            .unwrap();
        id
    }

    #[tokio::test]
    async fn bookmarks_are_listed_in_the_order_of_the_episode_and_can_be_deleted() {
        let ts = handle_test_startup().await;
        let episode = episode(podcast(&format!("Bookmarks-{}", Uuid::new_v4())));
        let path = format!("/api/v1/podcasts/episodes/{episode}/bookmarks");

        for (position, note) in [(900, " Buchtipp "), (30, "")] {
            let created = ts
                .test_server
                .post(&path)
                .json(&serde_json::json!({ "position": position, "note": note }))
                .await;
            assert_eq!(created.status_code(), 200);
        }
        let listed: serde_json::Value = ts.test_server.get(&path).await.json();
        assert_eq!(listed[0]["position"], 30);
        assert_eq!(listed[1]["note"], "Buchtipp");

        let first = listed[0]["id"].as_str().unwrap();
        let url = format!("/api/v1/bookmarks/{first}");
        assert_eq!(ts.test_server.delete(&url).await.status_code(), 204);
        assert_eq!(ts.test_server.delete(&url).await.status_code(), 404);
        let left: serde_json::Value = ts.test_server.get(&path).await.json();
        assert_eq!(left.as_array().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_bookmark_needs_an_episode_and_a_valid_position() {
        let ts = handle_test_startup().await;
        let known = episode(podcast(&format!("Bookmarks-{}", Uuid::new_v4())));
        for (id, position, status) in [(known, -1, 400), (Uuid::new_v4(), 10, 404)] {
            let response = ts
                .test_server
                .post(&format!("/api/v1/podcasts/episodes/{id}/bookmarks"))
                .json(&serde_json::json!({ "position": position }))
                .await;
            assert_eq!(response.status_code(), status);
        }
    }

    #[tokio::test]
    async fn nobody_sees_or_deletes_the_bookmarks_of_someone_else() {
        let _ts = handle_test_startup().await;
        let owner = create_user(&format!("owner-{}", Uuid::new_v4()));
        let other = create_user(&format!("other-{}", Uuid::new_v4()));
        let episode = episode(podcast(&format!("Bookmarks-{}", Uuid::new_v4())));
        let service = crate::test_support::tests::app_state()
            .bookmark_service
            .clone();
        let create = podfetch_library::dto::bookmark::BookmarkCreate {
            position: 5,
            note: String::new(),
        };
        let mine = service.create(owner.id.into(), episode, &create).unwrap();
        let id = Uuid::parse_str(&mine.id).unwrap();

        assert!(service.list(other.id.into(), episode).unwrap().is_empty());
        assert!(service.delete(other.id.into(), id).is_err());
        assert_eq!(service.list(owner.id.into(), episode).unwrap(), vec![mine]);
    }

    #[tokio::test]
    async fn bookmarks_go_with_the_podcast() {
        let _ts = handle_test_startup().await;
        let user = create_user(&format!("reader-{}", Uuid::new_v4()));
        let podcast_id = podcast(&format!("Bookmarks-{}", Uuid::new_v4()));
        let (gone, kept) = (episode(podcast_id), episode(podcast_id));
        let service = crate::test_support::tests::app_state()
            .bookmark_service
            .clone();
        let create = podfetch_library::dto::bookmark::BookmarkCreate {
            position: 5,
            note: String::new(),
        };
        for id in [gone, kept] {
            service.create(user.id.into(), id, &create).unwrap();
        }

        podfetch_library::services::podcast_removal::LibraryPodcastRemoval::new(database())
            .forget_podcast(podcast_id, &[gone])
            .unwrap();

        assert!(service.list(user.id.into(), gone).unwrap().is_empty());
        assert_eq!(service.list(user.id.into(), kept).unwrap().len(), 1);
    }

    #[tokio::test]
    async fn bookmarks_go_with_the_user() {
        let _ts = handle_test_startup().await;
        let user = create_user(&format!("leaving-{}", Uuid::new_v4()));
        let episode = episode(podcast(&format!("Bookmarks-{}", Uuid::new_v4())));
        let state = crate::test_support::tests::app_state();
        let create = podfetch_library::dto::bookmark::BookmarkCreate {
            position: 5,
            note: String::new(),
        };
        let bookmarks = || {
            state
                .bookmark_service
                .list(user.id.into(), episode)
                .unwrap()
                .len()
        };
        state
            .bookmark_service
            .create(user.id.into(), episode, &create)
            .unwrap();
        assert_eq!(bookmarks(), 1);

        let processor = state.event_bus.spawn_processor();
        state
            .event_bus
            .publish(&podfetch_identity::events::UserDeleted {
                user_id: user.id,
                username: user.username.clone(),
            })
            .unwrap();
        for _ in 0..100 {
            if bookmarks() == 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        processor.stop(std::time::Duration::from_secs(1)).await;

        assert_eq!(bookmarks(), 0);
    }

    #[tokio::test]
    async fn triage_decisions_go_with_the_user() {
        use podfetch_library::domain::episode_triage::{EpisodeTriageRepository, TriageStatus};

        let _ts = handle_test_startup().await;
        let leaving = create_user(&format!("leaving-{}", Uuid::new_v4()));
        let staying = create_user(&format!("staying-{}", Uuid::new_v4()));
        let episode = episode(podcast(&format!("Triage-{}", Uuid::new_v4())));
        let state = crate::test_support::tests::app_state();
        let repository =
            podfetch_library::persistence::adapters::EpisodeTriageRepositoryImpl::new(database());
        let triaged = |user: &Principal| {
            repository
                .list_triaged_episode_ids(user.id.into())
                .unwrap()
                .len()
        };
        for user in [&leaving, &staying] {
            state
                .episode_triage_service
                .set_status(user.id.into(), episode, TriageStatus::Queued)
                .unwrap();
            assert_eq!(triaged(user), 1);
        }

        let processor = state.event_bus.spawn_processor();
        state
            .event_bus
            .publish(&podfetch_identity::events::UserDeleted {
                user_id: leaving.id,
                username: leaving.username.clone(),
            })
            .unwrap();
        for _ in 0..100 {
            if triaged(&leaving) == 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        processor.stop(std::time::Duration::from_secs(1)).await;

        assert_eq!(triaged(&leaving), 0);
        assert_eq!(triaged(&staying), 1);
    }

    #[tokio::test]
    async fn playlists_go_with_the_user() {
        use podfetch_library::domain::playlist::{Playlist, PlaylistItem, PlaylistRepository};

        let _ts = handle_test_startup().await;
        let leaving = create_user(&format!("leaving-{}", Uuid::new_v4()));
        let staying = create_user(&format!("staying-{}", Uuid::new_v4()));
        let episode = episode(podcast(&format!("Playlists-{}", Uuid::new_v4())));
        let state = crate::test_support::tests::app_state();
        let repository = podfetch_library::persistence::PlaylistRepositoryImpl::new(database());
        let add_playlist = |user: &Principal| {
            let id = Uuid::new_v4().to_string();
            repository
                .insert_playlist(Playlist {
                    id: id.clone(),
                    name: format!("list-{id}"),
                    user_id: user.id.into(),
                    rules: None,
                })
                .unwrap();
            repository
                .insert_playlist_item(PlaylistItem {
                    playlist_id: id.clone(),
                    episode,
                    position: 0,
                })
                .unwrap();
            id
        };
        let playlists = |user: &Principal| repository.list_by_user(user.id.into()).unwrap().len();
        let items = |id: &str| repository.list_items_by_playlist_id(id).unwrap().len();
        let removed = [add_playlist(&leaving), add_playlist(&leaving)];
        let kept = add_playlist(&staying);
        assert_eq!(playlists(&leaving), 2);

        let processor = state.event_bus.spawn_processor();
        state
            .event_bus
            .publish(&podfetch_identity::events::UserDeleted {
                user_id: leaving.id,
                username: leaving.username.clone(),
            })
            .unwrap();
        for _ in 0..100 {
            if playlists(&leaving) == 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        processor.stop(std::time::Duration::from_secs(1)).await;

        assert_eq!(playlists(&leaving), 0);
        assert!(removed.iter().all(|id| items(id) == 0));
        assert_eq!(playlists(&staying), 1);
        assert_eq!(items(&kept), 1);
    }
}
