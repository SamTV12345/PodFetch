use crate::app_state::AppState;
use crate::controllers::podcast_episode_controller::resolve_episode_uuid;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use common_infrastructure::error::ErrorSeverity::{Error, Info, Warning};
use common_infrastructure::error::{CustomError, CustomErrorInner, ErrorType};
use podfetch_identity::api::Principal;
use podfetch_media::sponsorblock::detect::{
    ChapterSpan, DetectedAd, TimedText, ads_from_chapters, ads_from_transcript,
};
use podfetch_media::sponsorblock::marked::MarkedAdHit;
use podfetch_media::sponsorblock::{SkipPreferences, SponsorSegment};
use podfetch_transcripts::domain::TranscriptSegment;
use serde::{Deserialize, Serialize};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

#[derive(Serialize, Deserialize, Debug, Clone, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SponsorSegmentDto {
    pub uuid: String,
    pub category: String,
    pub action_type: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub votes: i32,
    pub locked: bool,
    pub duration_mismatch: bool,
    /// Where the segment comes from: `sponsorblock`, the ads PodFetch found
    /// itself in `chapters` or the `transcript`, or an ad someone `marked`.
    pub source: String,
    /// The marked ad this is one more reading of; unmark it with this id.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub marked_ad_id: Option<String>,
}

/// A stretch of an episode to remember as an ad.
#[derive(Serialize, Deserialize, Debug, Clone, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MarkAdRequest {
    pub start_ms: i64,
    pub end_ms: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MarkedAdDto {
    pub id: String,
    /// The text the ad is found by in the podcast's other episodes.
    pub text: String,
}

fn yes() -> bool {
    true
}

#[derive(Serialize, Deserialize, Debug, Clone, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SponsorblockUserSettingsDto {
    pub enabled: bool,
    pub skip_sponsor: bool,
    pub skip_selfpromo: bool,
    pub skip_interaction: bool,
    pub skip_intro: bool,
    pub skip_outro: bool,
    pub skip_preview: bool,
    pub skip_filler: bool,
    pub skip_music_offtopic: bool,
    /// Skip the ads PodFetch finds in chapters and transcripts. Older
    /// clients don't send it; they keep the default (on).
    #[serde(default = "yes")]
    pub skip_detected_ads: bool,
}

impl From<SponsorSegment> for SponsorSegmentDto {
    fn from(s: SponsorSegment) -> Self {
        Self {
            uuid: s.uuid,
            category: s.category,
            action_type: s.action_type,
            start_ms: s.start_ms,
            end_ms: s.end_ms,
            votes: s.votes,
            locked: s.locked,
            duration_mismatch: s.duration_mismatch,
            source: "sponsorblock".to_string(),
            marked_ad_id: None,
        }
    }
}

impl From<DetectedAd> for SponsorSegmentDto {
    fn from(ad: DetectedAd) -> Self {
        let source = ad.source.as_str();
        Self {
            uuid: format!("{source}-{}", ad.start_ms),
            category: "sponsor".to_string(),
            action_type: "skip".to_string(),
            start_ms: ad.start_ms,
            end_ms: ad.end_ms,
            votes: 0,
            locked: false,
            duration_mismatch: false,
            source: source.to_string(),
            marked_ad_id: None,
        }
    }
}

impl From<MarkedAdHit> for SponsorSegmentDto {
    fn from(hit: MarkedAdHit) -> Self {
        Self {
            uuid: format!("marked-{}-{}", hit.ad_id, hit.start_ms),
            category: "sponsor".to_string(),
            action_type: "skip".to_string(),
            start_ms: hit.start_ms,
            end_ms: hit.end_ms,
            votes: 0,
            locked: false,
            duration_mismatch: false,
            source: "marked".to_string(),
            marked_ad_id: Some(hit.ad_id),
        }
    }
}

impl From<SkipPreferences> for SponsorblockUserSettingsDto {
    fn from(p: SkipPreferences) -> Self {
        Self {
            enabled: p.enabled,
            skip_sponsor: p.skip_sponsor,
            skip_selfpromo: p.skip_selfpromo,
            skip_interaction: p.skip_interaction,
            skip_intro: p.skip_intro,
            skip_outro: p.skip_outro,
            skip_preview: p.skip_preview,
            skip_filler: p.skip_filler,
            skip_music_offtopic: p.skip_music_offtopic,
            skip_detected_ads: p.skip_detected_ads,
        }
    }
}

impl From<SponsorblockUserSettingsDto> for SkipPreferences {
    fn from(d: SponsorblockUserSettingsDto) -> Self {
        Self {
            enabled: d.enabled,
            skip_sponsor: d.skip_sponsor,
            skip_selfpromo: d.skip_selfpromo,
            skip_interaction: d.skip_interaction,
            skip_intro: d.skip_intro,
            skip_outro: d.skip_outro,
            skip_preview: d.skip_preview,
            skip_filler: d.skip_filler,
            skip_music_offtopic: d.skip_music_offtopic,
            skip_detected_ads: d.skip_detected_ads,
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SponsorblockEpisodeResponse {
    pub segments: Vec<SponsorSegmentDto>,
    pub preferences: SponsorblockUserSettingsDto,
}

#[utoipa::path(
    get,
    path = "/podcasts/episodes/{id}/sponsorblock",
    responses(
        (status = 200, description = "Skippable segments (SponsorBlock, the ads PodFetch detects in chapters and transcripts, and marked ads) + caller preferences", body = SponsorblockEpisodeResponse)
    ),
    tag = "sponsorblock"
)]
pub async fn get_episode_sponsorblock(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<SponsorblockEpisodeResponse>, CustomError> {
    let episode_uuid = resolve_episode_uuid(&state.episodes, &id)?;
    let episode_id = episode_uuid.to_string();
    let sponsorblock = &state.media.sponsorblock;

    let mut segments: Vec<SponsorSegmentDto> = sponsorblock
        .segments(&episode_id)?
        .into_iter()
        .map(Into::into)
        .collect();
    // Comparing a long transcript with the marked ads takes a moment on a
    // small machine.
    let reader = state.clone();
    let own = tokio::task::spawn_blocking(move || own_ads(&reader, episode_uuid))
        .await
        .map_err(|e| {
            tracing::error!("Looking for ads failed: {e}");
            CustomError::from(CustomErrorInner::Unknown(Error))
        })??;
    segments.extend(own);
    segments.sort_by_key(|segment| segment.start_ms);
    let preferences = sponsorblock.preferences(requester.id)?.into();

    Ok(Json(SponsorblockEpisodeResponse {
        segments,
        preferences,
    }))
}

#[utoipa::path(
    get,
    path = "/settings/sponsorblock",
    responses(
        (status = 200, description = "Current user's SponsorBlock preferences", body = SponsorblockUserSettingsDto)
    ),
    tag = "sponsorblock"
)]
pub async fn get_sponsorblock_settings(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
) -> Result<Json<SponsorblockUserSettingsDto>, CustomError> {
    let preferences = state.media.sponsorblock.preferences(requester.id)?;
    Ok(Json(preferences.into()))
}

#[utoipa::path(
    put,
    path = "/settings/sponsorblock",
    request_body = SponsorblockUserSettingsDto,
    responses(
        (status = 200, description = "Updated SponsorBlock preferences", body = SponsorblockUserSettingsDto)
    ),
    tag = "sponsorblock"
)]
pub async fn update_sponsorblock_settings(
    State(state): State<AppState>,
    Extension(requester): Extension<Principal>,
    Json(body): Json<SponsorblockUserSettingsDto>,
) -> Result<Json<SponsorblockUserSettingsDto>, CustomError> {
    state
        .media
        .sponsorblock
        .save_preferences(requester.id, &body.clone().into())?;
    Ok(Json(body))
}

#[utoipa::path(
    post,
    path = "/podcasts/episodes/{id}/marked-ads",
    request_body = MarkAdRequest,
    responses(
        (status = 200, description = "Remembers what the transcript says in this stretch as an ad: it is skipped wherever it is read in the podcast.", body = MarkedAdDto),
        (status = 400, description = "The stretch has too few words to find the ad by, or is too long for an ad."),
        (status = 403, description = "Only admins and uploaders mark ads: it changes what everyone hears."),
        (status = 404, description = "No episode with this id, or it has no transcript.")
    ),
    tag = "sponsorblock"
)]
pub async fn mark_ad(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
    Json(request): Json<MarkAdRequest>,
) -> Result<Json<MarkedAdDto>, ErrorType> {
    if !requester.is_privileged_user() {
        return Err(CustomErrorInner::Forbidden(Warning).into());
    }
    let episode_id = resolve_episode_uuid(&state.episodes, &id)?;
    let episode = state
        .episodes
        .get_podcast_episode_by_internal_id(episode_id)?
        .ok_or(CustomErrorInner::NotFound(Info))?;
    let (_, transcript) = state
        .transcript_service
        .get_preferred_segments(episode_id)?
        .ok_or(CustomErrorInner::NotFound(Info))?;
    let ad = state.media.sponsorblock.mark_ad(
        &episode.podcast_id,
        &timed_lines(&transcript),
        request.start_ms,
        request.end_ms,
    )?;
    Ok(Json(MarkedAdDto {
        id: ad.id,
        text: ad.text,
    }))
}

#[utoipa::path(
    delete,
    path = "/marked-ads/{id}",
    responses(
        (status = 204, description = "The text is no longer skipped, in any episode."),
        (status = 403, description = "Only admins and uploaders unmark ads."),
        (status = 404, description = "No marked ad with this id.")
    ),
    tag = "sponsorblock"
)]
pub async fn unmark_ad(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Extension(requester): Extension<Principal>,
) -> Result<StatusCode, CustomError> {
    if !requester.is_privileged_user() {
        return Err(CustomErrorInner::Forbidden(Warning).into());
    }
    state.media.sponsorblock.unmark_ad(&id)?;
    Ok(StatusCode::NO_CONTENT)
}

/// The lines of a transcript that have a time.
fn timed_lines(transcript: &[TranscriptSegment]) -> Vec<TimedText<'_>> {
    transcript
        .iter()
        .filter_map(|segment| {
            Some(TimedText {
                start_ms: i64::from(segment.start_ms?),
                end_ms: i64::from(segment.end_ms?),
                text: &segment.text,
            })
        })
        .collect()
}

/// The ads PodFetch finds itself: in the episode's chapters and preferred
/// transcript, and the ones marked in any episode of the podcast. Episodes
/// without chapters and transcript (or unknown ones) have none.
fn own_ads(
    state: &AppState,
    episode_id: uuid::Uuid,
) -> Result<Vec<SponsorSegmentDto>, CustomError> {
    let Some(episode) = state
        .episodes
        .get_podcast_episode_by_internal_id(episode_id)?
    else {
        return Ok(Vec::new());
    };
    let sponsorblock = &state.media.sponsorblock;
    let episode_ms = i64::from(episode.total_time) * 1000;

    let chapters = state
        .podcast_episode_chapter_service
        .get_chapters_by_episode_id(episode_id)?;
    let spans: Vec<ChapterSpan<'_>> = chapters
        .iter()
        .map(|chapter| ChapterSpan {
            title: &chapter.title,
            start_secs: i64::from(chapter.start_time),
            end_secs: i64::from(chapter.end_time),
        })
        .collect();
    let mut ads: Vec<SponsorSegmentDto> = ads_from_chapters(&spans, episode_ms)
        .into_iter()
        .map(Into::into)
        .collect();

    // Publishers that mark their ads as chapters know better than any rule,
    // but not better than someone who marked an ad they missed.
    let has_ad_chapters = !ads.is_empty();
    if has_ad_chapters && !sponsorblock.has_marked_ads(&episode.podcast_id)? {
        return Ok(ads);
    }
    if let Some((_, transcript)) = state
        .transcript_service
        .get_preferred_segments(episode_id)?
    {
        let lines = timed_lines(&transcript);
        if !has_ad_chapters {
            ads.extend(ads_from_transcript(&lines).into_iter().map(Into::into));
        }
        ads.extend(
            sponsorblock
                .marked_ads_in(&episode.podcast_id, &lines)?
                .into_iter()
                .map(Into::into),
        );
    }
    Ok(ads)
}

pub fn get_sponsorblock_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_episode_sponsorblock))
        .routes(routes!(get_sponsorblock_settings))
        .routes(routes!(update_sponsorblock_settings))
        .routes(routes!(mark_ad))
        .routes(routes!(unmark_ad))
}

#[cfg(test)]
mod tests {
    use crate::test_support::tests::handle_test_startup;
    use serde_json::{Value, json};
    use uuid::Uuid;

    #[tokio::test]
    async fn sponsorblock_settings_default_then_roundtrip() {
        let server = handle_test_startup().await;

        // 1. GET /api/v1/settings/sponsorblock → defaults
        let get_resp = server
            .test_server
            .get("/api/v1/settings/sponsorblock")
            .await;
        assert_eq!(get_resp.status_code(), 200);
        let defaults = get_resp.json::<Value>();
        assert_eq!(defaults["enabled"], json!(true));
        assert_eq!(defaults["skipSponsor"], json!(true));
        assert_eq!(defaults["skipSelfpromo"], json!(true));
        assert_eq!(defaults["skipInteraction"], json!(false));
        assert_eq!(defaults["skipDetectedAds"], json!(true));

        // 2. PUT /api/v1/settings/sponsorblock → update prefs
        let put_resp = server
            .test_server
            .put("/api/v1/settings/sponsorblock")
            .json(&json!({
                "enabled": true,
                "skipSponsor": false,
                "skipSelfpromo": true,
                "skipInteraction": true,
                "skipIntro": false,
                "skipOutro": false,
                "skipPreview": false,
                "skipFiller": false,
                "skipMusicOfftopic": false
            }))
            .await;
        assert_eq!(put_resp.status_code(), 200);

        // 3. GET again → changes persisted
        let get_resp2 = server
            .test_server
            .get("/api/v1/settings/sponsorblock")
            .await;
        assert_eq!(get_resp2.status_code(), 200);
        let updated = get_resp2.json::<Value>();
        assert_eq!(updated["skipSponsor"], json!(false));
        assert_eq!(updated["skipInteraction"], json!(true));
        assert_eq!(updated["enabled"], json!(true));
        // Older clients don't know the field: it keeps its default.
        assert_eq!(updated["skipDetectedAds"], json!(true));

        // 4. Optional: GET /api/v1/podcasts/episodes/{random-uuid}/sponsorblock
        //    → empty segments + default-like preferences (the user now has stored prefs)
        let episode_uuid = Uuid::new_v4().to_string();
        let ep_resp = server
            .test_server
            .get(&format!(
                "/api/v1/podcasts/episodes/{episode_uuid}/sponsorblock"
            ))
            .await;
        assert_eq!(ep_resp.status_code(), 200);
        let ep_body = ep_resp.json::<Value>();
        assert!(
            ep_body["segments"].as_array().unwrap().is_empty(),
            "no segments for a fresh episode"
        );
        // preferences reflect what we PUT above
        assert_eq!(ep_body["preferences"]["skipSponsor"], json!(false));
        assert_eq!(ep_body["preferences"]["skipInteraction"], json!(true));
    }

    #[tokio::test]
    async fn chapters_named_as_ads_become_skippable_segments() {
        use crate::test_support::tests::{app_state, test_connection};
        use diesel::{ExpressionMethods, RunQueryDsl};
        use podfetch_media::audio::Chapter;

        let server = handle_test_startup().await;
        let state = app_state();
        let podcast = state
            .podcasts
            .add_podcast_to_database(
                "Ad Chapters",
                "ad-chapters",
                "https://example.com/ad-chapters.xml",
                "http://localhost:8080/ui/default.jpg",
                "ad-chapters",
            )
            .unwrap();
        let episode_id = podfetch_domain::ids::new_id().to_string();
        {
            use podfetch_persistence::schema::podcast_episodes::dsl as pe;
            diesel::insert_into(pe::podcast_episodes)
                .values((
                    pe::id.eq(episode_id.clone()),
                    pe::podcast_id.eq(podcast.id.clone()),
                    pe::episode_id.eq("ad-chapters-1"),
                    pe::name.eq("Episode with an ad break"),
                    pe::url.eq("https://example.com/ad-chapters/1.mp3"),
                    pe::date_of_recording.eq("2026-12-01T00:00:00Z"),
                    pe::image_url.eq("http://localhost:8080/ui/default.jpg"),
                    pe::total_time.eq(1800),
                    pe::description.eq("ads in chapters"),
                    pe::guid.eq("ad-chapters-guid-1"),
                    pe::episode_numbering_processed.eq(false),
                ))
                .execute(&mut test_connection())
                .unwrap();
        }
        for (title, start, end) in [("Intro", 0, 60), ("Werbung", 60, 120), ("Story", 120, 1800)] {
            state
                .podcast_episode_chapter_service
                .save_chapter(
                    &Chapter {
                        title: Some(title.to_string()),
                        start: chrono::Duration::seconds(start),
                        end: Some(chrono::Duration::seconds(end)),
                        ..Default::default()
                    },
                    &episode_id,
                )
                .unwrap();
        }

        let body = server
            .test_server
            .get(&format!(
                "/api/v1/podcasts/episodes/{episode_id}/sponsorblock"
            ))
            .await
            .json::<Value>();

        assert_eq!(
            body["segments"],
            json!([{
                "uuid": "chapters-60000",
                "category": "sponsor",
                "actionType": "skip",
                "startMs": 60000,
                "endMs": 120000,
                "votes": 0,
                "locked": false,
                "durationMismatch": false,
                "source": "chapters"
            }])
        );
    }

    /// A podcast with one episode per transcript; its lines are ten seconds each.
    fn seed_transcripts(name: &str, episodes: &[&[&str]]) -> Vec<String> {
        use crate::test_support::tests::{app_state, test_connection};
        use diesel::RunQueryDsl;

        let podcast = app_state()
            .podcasts
            .add_podcast_to_database(
                name,
                name,
                &format!("https://example.com/{name}.xml"),
                "http://localhost:8080/ui/default.jpg",
                name,
            )
            .unwrap();
        let run = |sql: String| {
            diesel::sql_query(sql)
                .execute(&mut test_connection())
                .unwrap();
        };
        let now = "'2026-12-01 00:00:00'";
        let mut ids = Vec::new();
        for (i, lines) in episodes.iter().enumerate() {
            let (episode, transcript) = (Uuid::new_v4(), Uuid::new_v4());
            run(format!(
                "INSERT INTO podcast_episodes (id, podcast_id, episode_id, name, url, \
                 date_of_recording, image_url, total_time, description, guid, \
                 episode_numbering_processed) VALUES ('{episode}', '{}', '{name}-{i}', 'Episode', \
                 'https://example.com/{name}/{i}.mp3', '2026-12-0{}T00:00:00Z', 'i', 1800, 'd', \
                 '{name}-guid-{i}', FALSE)",
                podcast.id,
                i + 1
            ));
            run(format!(
                "INSERT INTO podcast_episode_transcripts (id, episode_id, source, mime_type, \
                 is_preferred, status, created_at, updated_at) VALUES ('{transcript}', \
                 '{episode}', 'feed', 'text/vtt', TRUE, 'parsed', {now}, {now})"
            ));
            for (idx, text) in lines.iter().enumerate() {
                run(format!(
                    "INSERT INTO podcast_episode_transcript_segments (id, transcript_id, idx, \
                     start_ms, end_ms, text) VALUES ('{}', '{transcript}', {idx}, {}, {}, '{text}')",
                    Uuid::new_v4(),
                    idx * 10_000,
                    (idx + 1) * 10_000
                ));
            }
            ids.push(episode.to_string());
        }
        ids
    }

    const SHOW: &str = "The king had two sons and the younger one wanted the throne for himself.";
    const AD_1: &str = "Covered California makes it easy to find a health plan for you.";
    const AD_2: &str = "Enroll before January thirty first and see if you qualify today.";

    #[tokio::test]
    async fn an_ad_marked_once_is_skipped_in_the_podcasts_other_episodes() {
        let server = handle_test_startup().await;
        let server = &server.test_server;
        let episodes = seed_transcripts(
            "marked-ads",
            &[&[AD_1, AD_2, SHOW], &[SHOW, SHOW, AD_1, AD_2]],
        );
        let elsewhere = seed_transcripts("marked-ads-elsewhere", &[&[AD_1, AD_2]]);
        let segments = async |episode: &str| {
            server
                .get(&format!("/api/v1/podcasts/episodes/{episode}/sponsorblock"))
                .await
                .json::<Value>()["segments"]
                .clone()
        };
        assert_eq!(segments(&episodes[1]).await, json!([]));

        let marked = server
            .post(&format!(
                "/api/v1/podcasts/episodes/{}/marked-ads",
                episodes[0]
            ))
            .json(&json!({ "startMs": 0, "endMs": 20_000 }))
            .await;
        assert_eq!(marked.status_code(), 200);
        let marked = marked.json::<Value>();
        assert_eq!(marked["text"], json!(format!("{AD_1} {AD_2}")));
        let id = marked["id"].as_str().unwrap();

        assert_eq!(
            segments(&episodes[1]).await,
            json!([{
                "uuid": format!("marked-{id}-20000"),
                "category": "sponsor",
                "actionType": "skip",
                "startMs": 20000,
                "endMs": 40000,
                "votes": 0,
                "locked": false,
                "durationMismatch": false,
                "source": "marked",
                "markedAdId": id
            }])
        );
        assert_eq!(segments(&episodes[0]).await[0]["startMs"], json!(0));
        // Another podcast keeps its own list.
        assert_eq!(segments(&elsewhere[0]).await, json!([]));

        let unmark = format!("/api/v1/marked-ads/{id}");
        assert_eq!(server.delete(&unmark).await.status_code(), 204);
        assert_eq!(segments(&episodes[1]).await, json!([]));
        assert_eq!(server.delete(&unmark).await.status_code(), 404);
    }

    #[tokio::test]
    async fn a_selection_that_cannot_find_the_ad_again_is_refused() {
        let server = handle_test_startup().await;
        let mut lines = vec!["Buy it now."];
        lines.extend([SHOW; 70]);
        let episode = &seed_transcripts("marked-ads-refused", &[&lines])[0];
        let mark = async |episode: &str, start: i64, end: i64| {
            server
                .test_server
                .post(&format!("/api/v1/podcasts/episodes/{episode}/marked-ads"))
                .json(&json!({ "startMs": start, "endMs": end }))
                .await
        };

        let short = mark(episode, 0, 10_000).await;
        assert_eq!(short.status_code(), 400);
        assert!(short.text().contains("MARKED_AD_TOO_SHORT"));
        let backwards = mark(episode, 50_000, 10_000).await;
        assert!(backwards.text().contains("MARKED_AD_TOO_SHORT"));
        let long = mark(episode, 0, 700_000).await;
        assert_eq!(long.status_code(), 400);
        assert!(long.text().contains("MARKED_AD_TOO_LONG"));
        let unknown = mark(&Uuid::new_v4().to_string(), 0, 20_000).await;
        assert_eq!(unknown.status_code(), 404);
    }

    #[tokio::test]
    async fn listeners_cannot_mark_or_unmark_ads_for_everyone() {
        use crate::app_state::AppState;
        use crate::test_utils::test_builder::user_test_builder::tests::UserTestDataBuilder;
        use axum::extract::{Path, State};
        use axum::{Extension, Json};
        use podfetch_identity::api::Principal;

        let _server = handle_test_startup().await;
        let state: AppState = crate::test_support::tests::app_state();
        let listener = || Extension(Principal::from(&UserTestDataBuilder::new().build()));

        let mark = super::mark_ad(
            State(state.clone()),
            Path(Uuid::new_v4().to_string()),
            listener(),
            Json(super::MarkAdRequest {
                start_ms: 0,
                end_ms: 20_000,
            }),
        )
        .await;
        assert!(matches!(
            mark,
            Err(super::ErrorType::CustomErrorType(e))
                if matches!(e.inner, super::CustomErrorInner::Forbidden(_))
        ));
        let unmark = super::unmark_ad(State(state), Path("any".to_string()), listener()).await;
        assert!(matches!(
            unmark.unwrap_err().inner,
            super::CustomErrorInner::Forbidden(_)
        ));
    }
}
