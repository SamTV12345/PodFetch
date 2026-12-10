use crate::app_state::AppState;
use crate::controllers::podcast_episode_controller::resolve_episode_uuid;
use axum::extract::{Path, State};
use axum::{Extension, Json};
use common_infrastructure::error::CustomError;
use podfetch_identity::api::Principal;
use podfetch_media::sponsorblock::detect::{
    ChapterSpan, DetectedAd, TimedText, ads_from_chapters, ads_from_transcript,
};
use podfetch_media::sponsorblock::{SkipPreferences, SponsorSegment};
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
    /// Where the segment comes from: `sponsorblock`, or the ads PodFetch
    /// found itself in `chapters` or the `transcript`.
    pub source: String,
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
        (status = 200, description = "Skippable segments (SponsorBlock and the ads PodFetch detects in chapters and transcripts) + caller preferences", body = SponsorblockEpisodeResponse)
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
    segments.extend(
        detected_ads(&state, episode_uuid)?
            .into_iter()
            .map(Into::into),
    );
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

/// The ads in the episode's chapters and preferred transcript. Episodes
/// without either (or unknown ones) have none.
fn detected_ads(state: &AppState, episode_id: uuid::Uuid) -> Result<Vec<DetectedAd>, CustomError> {
    let Some(episode) = state
        .episodes
        .get_podcast_episode_by_internal_id(episode_id)?
    else {
        return Ok(Vec::new());
    };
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
    let mut ads = ads_from_chapters(&spans, episode_ms);

    // Publishers that mark their ads as chapters know better than any rule.
    if ads.is_empty()
        && let Some((_, segments)) = state
            .transcript_service
            .get_preferred_segments(episode_id)?
    {
        let lines: Vec<TimedText<'_>> = segments
            .iter()
            .filter_map(|segment| {
                Some(TimedText {
                    start_ms: i64::from(segment.start_ms?),
                    end_ms: i64::from(segment.end_ms?),
                    text: &segment.text,
                })
            })
            .collect();
        ads = ads_from_transcript(&lines);
    }
    Ok(ads)
}

pub fn get_sponsorblock_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_episode_sponsorblock))
        .routes(routes!(get_sponsorblock_settings))
        .routes(routes!(update_sponsorblock_settings))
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
}
