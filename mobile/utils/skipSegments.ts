import type { components } from '@/schema'

export type SkipSegment = components['schemas']['SponsorSegmentDto']
export type SkipPreferences = components['schemas']['SponsorblockUserSettingsDto']

/** Which preference switches a SponsorBlock category on. */
const CATEGORY_PREFERENCE: Record<string, keyof SkipPreferences> = {
    sponsor: 'skipSponsor',
    selfpromo: 'skipSelfpromo',
    interaction: 'skipInteraction',
    intro: 'skipIntro',
    outro: 'skipOutro',
    preview: 'skipPreview',
    filler: 'skipFiller',
    music_offtopic: 'skipMusicOfftopic',
}

/** Segments closer than this to their end are left to play out. */
const END_MARGIN_SECONDS = 0.5

/** The segments the user wants skipped, ordered by start (same rules as the web player). */
export const skippableSegments = (segments: SkipSegment[], preferences: SkipPreferences | undefined): SkipSegment[] => {
    if (!preferences?.enabled) return []
    return segments
        .filter((segment) => {
            if (segment.actionType !== 'skip' || segment.endMs <= segment.startMs) return false
            if (segment.source === 'sponsorblock' || segment.source === undefined) {
                const preference = CATEGORY_PREFERENCE[segment.category]
                return !segment.durationMismatch && preference !== undefined && preferences[preference] === true
            }
            // Ads PodFetch found itself; on unless switched off.
            return preferences.skipDetectedAds !== false
        })
        .sort((a, b) => a.startMs - b.startMs)
}

/** The segment `seconds` is in, unless the user chose to hear it. */
export const segmentAt = (segments: SkipSegment[], seconds: number, heard: ReadonlySet<string>) =>
    segments.find(
        (segment) =>
            !heard.has(segment.uuid) &&
            seconds >= segment.startMs / 1000 &&
            seconds < segment.endMs / 1000 - END_MARGIN_SECONDS,
    )

/** A segment's length for the notice: `45 s` or `1:30`. */
export const formatSegmentLength = (segment: SkipSegment) => {
    const seconds = Math.round((segment.endMs - segment.startMs) / 1000)
    return seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds} s`
}

/** Whether a segment is an ad (as opposed to an intro, a filler, ...). */
export const isAd = (segment: SkipSegment) => segment.source !== 'sponsorblock' || segment.category === 'sponsor'

/** Where the skipped segments lie, in percent of the episode. */
export const segmentRanges = (segments: SkipSegment[], durationSeconds: number) =>
    durationSeconds > 0
        ? segments.map((segment) => {
              const left = Math.min(100, (segment.startMs / 1000 / durationSeconds) * 100)
              const right = Math.min(100, (segment.endMs / 1000 / durationSeconds) * 100)
              return { uuid: segment.uuid, left, width: Math.max(0, right - left) }
          })
        : []
