import { useEffect, useEffectEvent, useRef } from 'react'
import i18n from '@/language/i18n'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'
import { useMediaElement } from './PlayerProvider'
import { useCurrentEpisode } from './queue'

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

/** The segments the user wants skipped, ordered by start. */
export const skippableSegments = (segments: SkipSegment[], preferences: SkipPreferences | undefined): SkipSegment[] => {
    if (!preferences?.enabled) {
        return []
    }
    return segments
        .filter((segment) => {
            if (segment.actionType !== 'skip' || segment.endMs <= segment.startMs) {
                return false
            }
            if (segment.source === 'sponsorblock') {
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

const formatLength = (ms: number) => {
    const seconds = Math.round(ms / 1000)
    return seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds} s`
}

/** The skippable segments of the episode that is playing. */
export const usePlayingSkipSegments = (): SkipSegment[] => {
    const id = useCurrentEpisode()?.podcastEpisode.id
    const response = $api.useQuery(
        'get',
        '/api/v1/podcasts/episodes/{id}/sponsorblock',
        { params: { path: { id: id ?? '' } } },
        { enabled: id !== undefined },
    ).data
    return id === undefined ? [] : skippableSegments(response?.segments ?? [], response?.preferences)
}

/**
 * Jumps over ads and other segments the user wants skipped, with a toast to
 * listen to it after all. A segment the user seeks into on purpose plays.
 * Mounted once, with the media engine.
 */
export const useSkipSegments = () => {
    const media = useMediaElement()
    const episodeId = useCurrentEpisode()?.podcastEpisode.id
    const segments = usePlayingSkipSegments()
    /** Segments to play after all: skipped once, undone, or sought into. */
    const heard = useRef(new Set<string>())
    /** True while our own jump is seeking, so it doesn't count as the user's. */
    const jumping = useRef(false)

    useEffect(() => {
        if (episodeId !== undefined) {
            heard.current = new Set()
        }
    }, [episodeId])

    const onTimeUpdate = useEffectEvent(() => {
        if (media.seeking) return
        const segment = segmentAt(segments, media.currentTime, heard.current)
        if (!segment) return
        heard.current.add(segment.uuid)
        jumping.current = true
        media.currentTime = segment.endMs / 1000
        const label =
            segment.source === 'sponsorblock' && segment.category !== 'sponsor' ? 'skipped-segment' : 'skipped-ad'
        enqueueSnackbar(i18n.t(label, { length: formatLength(segment.endMs - segment.startMs) }), {
            id: `skip-${segment.uuid}`,
            action: {
                label: i18n.t('skip-undo'),
                onClick: () => {
                    jumping.current = true
                    media.currentTime = segment.startMs / 1000
                },
            },
        })
    })

    const onSeeking = useEffectEvent(() => {
        if (jumping.current) {
            jumping.current = false
            return
        }
        const segment = segmentAt(segments, media.currentTime, heard.current)
        if (segment) {
            heard.current.add(segment.uuid)
        }
    })

    useEffect(() => {
        const timeupdate = () => onTimeUpdate()
        const seeking = () => onSeeking()
        media.addEventListener('timeupdate', timeupdate)
        media.addEventListener('seeking', seeking)
        return () => {
            media.removeEventListener('timeupdate', timeupdate)
            media.removeEventListener('seeking', seeking)
        }
    }, [media])
}

/** Where the skipped segments lie, in percent of the episode. */
export const segmentRanges = (segments: SkipSegment[], duration: number) =>
    duration > 0
        ? segments.map((segment) => ({
              uuid: segment.uuid,
              left: Math.min(100, (segment.startMs / 1000 / duration) * 100),
              width: Math.max(
                  0,
                  Math.min(100, (segment.endMs / 1000 / duration) * 100) - (segment.startMs / 1000 / duration) * 100,
              ),
          }))
        : []
