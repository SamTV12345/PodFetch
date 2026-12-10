import type { AudioPlayer } from 'expo-audio'
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { $api } from '@/client'
import { useStore } from '@/store/store'
import { type SkipSegment, segmentAt, skippableSegments } from '@/utils/skipSegments'

/**
 * A jump between two status updates longer than this came from a seek, not
 * from playing (updates come about every half second, at up to 3x speed).
 */
const SEEK_THRESHOLD_SECONDS = 3

type SkipNoticeState = {
    /** The segment that was just skipped, with a way to hear it after all. */
    notice: { segment: SkipSegment; listen: () => void } | null
    show: (segment: SkipSegment, listen: () => void) => void
    dismiss: () => void
}

/** The "Skipped an ad" notice over the mini player. */
export const useSkipNotice = create<SkipNoticeState>((set) => ({
    notice: null,
    show: (segment, listen) => set({ notice: { segment, listen } }),
    dismiss: () => set({ notice: null }),
}))

/** The skippable segments of the playing episode. */
export const usePlayingSkipSegments = (): SkipSegment[] => {
    const id = useStore((state) => state.podcastEpisodeRecord?.podcastEpisode.id)
    const offline = useStore((state) => state.offlineMode)
    const { data } = $api.useQuery(
        'get',
        '/api/v1/podcasts/episodes/{id}/sponsorblock',
        { params: { path: { id: id ?? '' } } },
        { enabled: Boolean(id) && !offline, staleTime: 5 * 60_000 },
    )
    return id ? skippableSegments(data?.segments ?? [], data?.preferences) : []
}

/**
 * Jumps over ads and other segments the user wants skipped, like the web
 * player: a notice offers to listen after all, and a segment the user seeks
 * into on purpose plays.
 */
export const useSkipSegments = (player: AudioPlayer, currentTime: number, episodeId: string | undefined) => {
    const segments = usePlayingSkipSegments()
    /** Segments to play after all: skipped once, undone, or sought into. */
    const heard = useRef(new Set<string>())
    const lastTime = useRef<number | null>(null)
    /** Where our own jump lands, so it doesn't count as the user's seek. */
    const jumpTarget = useRef<number | null>(null)
    const show = useSkipNotice((state) => state.show)

    // A new episode starts with nothing heard.
    useEffect(() => {
        if (episodeId === undefined) return
        heard.current = new Set()
        lastTime.current = null
        jumpTarget.current = null
        useSkipNotice.getState().dismiss()
    }, [episodeId])

    useEffect(() => {
        const previous = lastTime.current
        lastTime.current = currentTime
        // From the very start it is the resume position, not a seek.
        const jumped = previous !== null && previous > 1 && Math.abs(currentTime - previous) > SEEK_THRESHOLD_SECONDS
        const ours = jumpTarget.current !== null && Math.abs(currentTime - jumpTarget.current) < SEEK_THRESHOLD_SECONDS
        if (ours) jumpTarget.current = null

        const segment = segmentAt(segments, currentTime, heard.current)
        if (!segment) return
        heard.current.add(segment.uuid)
        if (jumped && !ours) {
            // The user sought into the segment: let it play.
            return
        }
        jumpTarget.current = segment.endMs / 1000
        player.seekTo(segment.endMs / 1000)
        show(segment, () => {
            jumpTarget.current = segment.startMs / 1000
            player.seekTo(segment.startMs / 1000)
        })
    }, [currentTime, segments, player, show])
}
