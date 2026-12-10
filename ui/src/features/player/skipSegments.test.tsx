import { act, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enqueueSnackbar } from '@/lib/toast'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from './AudioPlayerSlice'
import { useMediaElement } from './PlayerProvider'
import {
    type SkipPreferences,
    type SkipSegment,
    segmentAt,
    segmentRanges,
    skippableSegments,
    usePlayingSkipSegments,
    useSkipSegments,
} from './skipSegments'
import { usePlayback } from './usePlayback'

vi.mock('@/lib/toast', () => ({ enqueueSnackbar: vi.fn() }))

const segment = (overrides: Partial<SkipSegment>): SkipSegment => ({
    uuid: `${overrides.source ?? 'sponsorblock'}-${overrides.startMs ?? 0}`,
    category: 'sponsor',
    actionType: 'skip',
    startMs: 0,
    endMs: 30_000,
    durationMismatch: false,
    votes: 0,
    locked: false,
    source: 'sponsorblock',
    ...overrides,
})

const preferences = (overrides: Partial<SkipPreferences> = {}): SkipPreferences => ({
    enabled: true,
    skipDetectedAds: true,
    skipSponsor: true,
    skipSelfpromo: false,
    skipInteraction: false,
    skipIntro: false,
    skipOutro: false,
    skipPreview: false,
    skipFiller: false,
    skipMusicOfftopic: false,
    ...overrides,
})

describe('which segments are skipped', () => {
    it('follows the category switches for SponsorBlock segments', () => {
        const sponsor = segment({ startMs: 50_000, endMs: 60_000 })
        const intro = segment({ category: 'intro', startMs: 0, endMs: 10_000 })
        expect(skippableSegments([sponsor, intro], preferences())).toEqual([sponsor])
        expect(skippableSegments([sponsor, intro], preferences({ skipIntro: true }))).toEqual([intro, sponsor])
    })

    it('skips detected ads unless switched off', () => {
        const ad = segment({ source: 'transcript', startMs: 600_000, endMs: 640_000 })
        expect(skippableSegments([ad], preferences())).toEqual([ad])
        expect(skippableSegments([ad], preferences({ skipSponsor: false }))).toEqual([ad])
        expect(skippableSegments([ad], preferences({ skipDetectedAds: false }))).toEqual([])
    })

    it('skips nothing when skipping is off or the timing does not match the file', () => {
        const ad = segment({ source: 'chapters' })
        expect(skippableSegments([ad], preferences({ enabled: false }))).toEqual([])
        expect(skippableSegments([ad], undefined)).toEqual([])
        expect(skippableSegments([segment({ durationMismatch: true })], preferences())).toEqual([])
        expect(skippableSegments([segment({ actionType: 'mute' })], preferences())).toEqual([])
    })

    it('finds the segment a position is in, leaving out heard ones and the last half second', () => {
        const ad = segment({ startMs: 10_000, endMs: 20_000 })
        expect(segmentAt([ad], 15, new Set())).toBe(ad)
        expect(segmentAt([ad], 19.8, new Set())).toBeUndefined()
        expect(segmentAt([ad], 15, new Set([ad.uuid]))).toBeUndefined()
        expect(segmentAt([ad], 9, new Set())).toBeUndefined()
    })

    it('places segments on the progress bar in percent', () => {
        expect(segmentRanges([segment({ startMs: 25_000, endMs: 50_000 })], 100)).toEqual([
            { uuid: 'sponsorblock-25000', left: 25, width: 25 },
        ])
        expect(segmentRanges([segment({})], 0)).toEqual([])
    })
})

let media: HTMLMediaElement
let playback: ReturnType<typeof usePlayback>
let loaded: SkipSegment[] = []
const Probe = () => {
    useSkipSegments()
    loaded = usePlayingSkipSegments()
    playback = usePlayback()
    media = useMediaElement()
    return null
}

describe('useSkipSegments', () => {
    const episode = anEpisode({ episode_id: 'e1', total_time: 1800, local_url: 'http://localhost/e1.mp3' })
    const ad = segment({ source: 'transcript', startMs: 600_000, endMs: 645_000 })

    beforeEach(() => {
        server.use(
            http.get(`${API}/api/v1/podcasts/episodes/:id/sponsorblock`, () =>
                HttpResponse.json({ segments: [ad], preferences: preferences() }),
            ),
            http.post(`${API}/api/v1/podcasts/episode`, () => HttpResponse.json({})),
        )
    })
    afterEach(() => {
        useAudioPlayer.setState(useAudioPlayer.getInitialState())
        vi.restoreAllMocks()
        vi.mocked(enqueueSnackbar).mockClear()
    })

    const start = async () => {
        renderWithProviders(<Probe />)
        vi.spyOn(media, 'play').mockResolvedValue()
        vi.spyOn(media, 'pause').mockImplementation(() => {})
        vi.spyOn(media, 'load').mockImplementation(() => {})
        await act(() => playback.playList([episode], 0))
        await waitFor(() => expect(loaded).toEqual([ad]))
    }
    const playTo = (seconds: number) =>
        act(() => {
            media.currentTime = seconds
            media.dispatchEvent(new Event('timeupdate'))
        })

    it('jumps over an ad and offers to listen to it', async () => {
        await start()
        await playTo(610)
        expect(media.currentTime).toBe(645)
        expect(enqueueSnackbar).toHaveBeenCalledWith(
            'Skipped an ad (45 s)',
            expect.objectContaining({ action: expect.objectContaining({ label: 'Listen' }) }),
        )

        // "Listen" goes back and lets the ad play.
        const options = vi.mocked(enqueueSnackbar).mock.calls[0]?.[1] as unknown as { action: { onClick: () => void } }
        act(() => options.action.onClick())
        expect(media.currentTime).toBe(600)
        await playTo(610)
        expect(media.currentTime).toBe(610)
    })

    it('plays an ad the user seeks into on purpose', async () => {
        await start()
        act(() => {
            media.currentTime = 620
            media.dispatchEvent(new Event('seeking'))
        })
        await playTo(621)
        expect(media.currentTime).toBe(621)
        expect(enqueueSnackbar).not.toHaveBeenCalled()
    })
})
