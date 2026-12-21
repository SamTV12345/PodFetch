import { act } from '@testing-library/react-native'
import { useSleepTimer } from '@/hooks/useSleepTimer'
import { offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { files, flush } from '@/test/fileSystem'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'
import { AudioProvider } from './AudioProvider'

// expo-audio replaced by a player per source and a status the test moves forward.
type FakePlayer = { source: string; play: jest.Mock; pause: jest.Mock; seekTo: jest.Mock; setPlaybackRate: jest.Mock }
const mockAudio = {
    players: new Map<string, FakePlayer>(),
    status: { currentTime: 0, duration: 0, playing: false },
    setStatus: (_: unknown) => {},
}
jest.mock('expo-audio', () => {
    const { useState } = require('react')
    return {
        useAudioPlayer: (source: string) => {
            let player = mockAudio.players.get(source)
            if (!player) {
                player = { source, play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(), setPlaybackRate: jest.fn() }
                mockAudio.players.set(source, player)
            }
            return player
        },
        useAudioPlayerStatus: () => {
            const [status, setStatus] = useState(mockAudio.status)
            mockAudio.setStatus = setStatus
            return status
        },
    }
})

const SAVE = 'POST /api/v1/podcasts/episode'

const play = (episode = anEpisode(), position = 0) =>
    act(() => useStore.getState().playEpisode(episode, aPodcast(), { position, total: 1800 } as never))

/** Lets the URL lookup finish and the provider's 100 ms start delay pass. */
const started = () =>
    act(async () => {
        await flush()
        await new Promise((resolve) => setTimeout(resolve, 150))
    })

const currentPlayer = () => useStore.getState().audioPlayer as unknown as FakePlayer | undefined

beforeEach(() => {
    mockAudio.players.clear()
    mockAudio.status = { currentTime: 0, duration: 0, playing: false }
    useStore.setState({
        podcastEpisodeRecord: undefined,
        audioPlayer: undefined,
        isPlaying: false,
        playbackRate: 1,
        serverUrl: 'https://pod.example',
        authType: 'basic',
        basicAuthUsername: 'anna',
        basicAuthPassword: 'geheim',
        userApiKey: 'key-1',
    })
    mockApi({ [SAVE]: { json: {} } })
    jest.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('plays the copy on the server with the api key and resumes at the saved position', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ local_url: '/podcasts/folge.mp3' }), 120)
    await started()

    const player = currentPlayer()
    expect(player?.source).toBe('https://pod.example/podcasts/folge.mp3?apiKey=key-1')
    expect(player?.seekTo).toHaveBeenCalledWith(120)
    expect(player?.play).toHaveBeenCalledTimes(1)
    expect(useStore.getState().isPlaying).toBe(true)
})

it('prefers a downloaded file, so episodes play without network', async () => {
    const path = 'file:///documents/episodes/ep-1.mp3'
    files.set(path, 100)
    await offlineDB.saveDownloadedEpisode({
        episodeId: 'ep-1',
        podcastId: 'pod-1',
        name: 'Folge',
        localPath: path,
        originalUrl: '',
        imageUrl: '',
        totalTime: 1,
        downloadedAt: '2026-01-01T00:00:00Z',
        fileSize: 100,
        podcastName: '',
        podcastImageUrl: '',
    })
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ episode_id: 'ep-1', local_url: '/podcasts/folge.mp3' }))
    await started()

    expect(currentPlayer()?.source).toBe(path)
    expect(currentPlayer()?.seekTo).not.toHaveBeenCalled()
})

it('streams from the feed when the server has no copy, without the api key', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ local_url: '', url: 'https://cdn.example/original.mp3' }))
    await started()

    expect(currentPlayer()?.source).toBe('https://cdn.example/original.mp3')
})

it('switches to the next episode and starts it once', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ episode_id: 'a', local_url: '/a.mp3' }))
    await started()
    const first = currentPlayer()
    await play(anEpisode({ episode_id: 'b', local_url: '/b.mp3' }))
    await started()

    expect(first?.pause).toHaveBeenCalled()
    expect(currentPlayer()?.source).toBe('https://pod.example/b.mp3?apiKey=key-1')
    expect(currentPlayer()?.play).toHaveBeenCalledTimes(1)
})

it('saves the progress at most every ten seconds while playing', async () => {
    let now = 1_000_000
    jest.spyOn(Date, 'now').mockImplementation(() => now)
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    await play(anEpisode({ episode_id: 'ep-1', local_url: '/a.mp3' }))
    await started()

    const tick = async (seconds: number) => {
        now += 1000
        await act(async () => {
            mockAudio.setStatus({ currentTime: seconds, duration: 1800, playing: true })
            await flush()
        })
    }
    await tick(60)
    await tick(61)
    now += 10_000
    await tick(72)

    expect(useStore.getState().audioProgress).toBeCloseTo((72 / 1800) * 100)
    expect(requestsTo(SAVE).map((r) => (r.body as { time: number }).time)).toEqual([60, 72])
})

it('plays every episode at the chosen speed', async () => {
    useStore.setState({ playbackRate: 1.5 })
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    await play(anEpisode({ local_url: '/a.mp3' }))
    await started()
    expect(currentPlayer()?.setPlaybackRate).toHaveBeenLastCalledWith(1.5)

    await act(() => useStore.getState().setPlaybackRate(2))
    expect(currentPlayer()?.setPlaybackRate).toHaveBeenLastCalledWith(2)
})

describe('the sleep timer', () => {
    let now = 1_000_000
    const tick = (playing = true) =>
        act(async () => {
            mockAudio.setStatus({ currentTime: now / 1000, duration: 18_000, playing })
            await flush()
        })

    beforeEach(async () => {
        await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
        await play(anEpisode({ local_url: '/a.mp3' }))
        await started()
        jest.spyOn(Date, 'now').mockImplementation(() => now)
        useSleepTimer.getState().start(5)
    })
    afterEach(() => useSleepTimer.getState().cancel())

    it('pauses with the first status after it ran out, no JS timer needed', async () => {
        now += 299_000
        await tick()
        expect(currentPlayer()?.pause).not.toHaveBeenCalled()

        now += 1_000
        await tick()
        expect(currentPlayer()?.pause).toHaveBeenCalledTimes(1)
        expect(useStore.getState().isPlaying).toBe(false)
        expect(useSleepTimer.getState().endsAt).toBeNull()
    })

    it('does not pause an episode resumed long after it ran out', async () => {
        await tick(false)
        now += 3_600_000
        await tick()

        expect(currentPlayer()?.pause).not.toHaveBeenCalled()
        expect(useSleepTimer.getState().endsAt).toBeNull()
    })
})
