import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { AudioPlayer } from 'expo-audio'
import { useStore } from '@/store/store'
import { mockApi } from '@/test/api'
import { anEpisode } from '@/test/fixtures'
import { queryWrapper } from '@/test/render'
import { usePlayingSkipSegments, useSkipNotice, useSkipSegments } from './useSkipSegments'

const ad = {
    uuid: 'transcript-600000',
    category: 'sponsor',
    actionType: 'skip',
    startMs: 600_000,
    endMs: 645_000,
    votes: 0,
    locked: false,
    durationMismatch: false,
    source: 'transcript',
}
const preferences = {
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
}

beforeEach(() => {
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        offlineMode: false,
        podcastEpisodeRecord: { podcastEpisode: anEpisode({ id: '1' }) } as never,
    })
    useSkipNotice.setState({ notice: null })
    mockApi({ 'GET /api/v1/podcasts/episodes/1/sponsorblock': { json: { segments: [ad], preferences } } })
})

/** Renders the hook at `time` seconds, once the segments are there. */
const setup = async () => {
    const player = { seekTo: jest.fn() } as unknown as AudioPlayer & { seekTo: jest.Mock }
    const hook = await renderHook(
        ({ time }: { time: number }) => {
            useSkipSegments(player, time, '1')
            return usePlayingSkipSegments()
        },
        { wrapper: queryWrapper(), initialProps: { time: 599 } },
    )
    await waitFor(() => expect(hook.result.current).toHaveLength(1))
    return { player, ...hook }
}

it('jumps over an ad and offers to listen to it', async () => {
    const { player, rerender } = await setup()
    await act(() => rerender({ time: 600.4 }))
    expect(player.seekTo).toHaveBeenCalledWith(645)
    expect(useSkipNotice.getState().notice?.segment.uuid).toBe(ad.uuid)

    // "Listen" goes back and the ad plays.
    await act(() => useSkipNotice.getState().notice?.listen())
    expect(player.seekTo).toHaveBeenLastCalledWith(600)
    await act(() => rerender({ time: 600.2 }))
    await act(() => rerender({ time: 601 }))
    expect(player.seekTo).toHaveBeenCalledTimes(2)
})

it('plays an ad the user seeks into on purpose', async () => {
    const { player, rerender } = await setup()
    await act(() => rerender({ time: 620 }))
    await act(() => rerender({ time: 620.5 }))
    expect(player.seekTo).not.toHaveBeenCalled()
    expect(useSkipNotice.getState().notice).toBeNull()
})

it('skips nothing while offline', async () => {
    useStore.setState({ offlineMode: true })
    const player = { seekTo: jest.fn() } as unknown as AudioPlayer
    const { rerender } = await renderHook(({ time }: { time: number }) => useSkipSegments(player, time, '1'), {
        wrapper: queryWrapper(),
        initialProps: { time: 599 },
    })
    await act(() => rerender({ time: 600.4 }))
    expect(player.seekTo).not.toHaveBeenCalled()
})
