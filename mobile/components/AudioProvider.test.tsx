import { act } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { lockScreenMetadata } from '@/hooks/useLockScreen'
import { useSleepTimer } from '@/hooks/useSleepTimer'
import { offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { files, flush } from '@/test/fileSystem'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'
import { AudioProvider } from './AudioProvider'

// expo-audio replaced by a player that keeps its source and a status the test moves forward.
const mockPlayer = {
    source: null as string | null,
    replace: jest.fn((source: string) => {
        mockPlayer.source = source
    }),
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(),
    setPlaybackRate: jest.fn(),
    setActiveForLockScreen: jest.fn(),
    clearLockScreenControls: jest.fn(),
}
const mockAudio = { setStatus: (_: unknown) => {} }
const mockSetAudioMode = jest.fn(async (_mode: unknown) => {})
jest.mock('expo-audio', () => {
    const { useState } = require('react')
    return {
        setAudioModeAsync: (mode: unknown) => mockSetAudioMode(mode),
        useAudioPlayer: () => mockPlayer,
        useAudioPlayerStatus: () => {
            const [status, setStatus] = useState({ currentTime: 0, duration: 0, playing: false })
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

/** The player reports where it is. */
const report = (currentTime: number, playing = true) =>
    act(async () => {
        mockAudio.setStatus({ currentTime, duration: 1800, playing })
        await flush()
    })

beforeEach(() => {
    jest.clearAllMocks()
    mockPlayer.source = null
    useStore.setState({
        podcastEpisodeRecord: undefined,
        audioPlayer: undefined,
        isPlaying: false,
        castSession: null,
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

    expect(mockPlayer.source).toBe('https://pod.example/podcasts/folge.mp3?apiKey=key-1')
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(120)
    expect(mockPlayer.play).toHaveBeenCalledTimes(1)
    expect(useStore.getState().audioPlayer).toBe(mockPlayer)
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

    expect(mockPlayer.source).toBe(path)
    expect(mockPlayer.seekTo).not.toHaveBeenCalled()
})

it('streams from the feed when the server has no copy, without the api key', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ local_url: '', url: 'https://cdn.example/original.mp3' }))
    await started()

    expect(mockPlayer.source).toBe('https://cdn.example/original.mp3')
})

it('switches to the next episode and starts it once', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ episode_id: 'a', local_url: '/a.mp3' }))
    await started()
    await play(anEpisode({ episode_id: 'b', local_url: '/b.mp3' }))
    await started()

    expect(mockPlayer.pause).toHaveBeenCalled()
    expect(mockPlayer.source).toBe('https://pod.example/b.mp3?apiKey=key-1')
    expect(mockPlayer.play).toHaveBeenCalledTimes(2)
})

it('starts the same episode again without loading it again', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ local_url: '/a.mp3' }))
    await started()
    await play(anEpisode({ local_url: '/a.mp3' }), 30)
    await started()

    expect(mockPlayer.replace).toHaveBeenCalledTimes(1)
    expect(mockPlayer.play).toHaveBeenCalledTimes(2)
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(30)
})

it('never saves the position of the previous episode for the next one', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    let now = 1_000_000
    jest.spyOn(Date, 'now').mockImplementation(() => now)
    await play(anEpisode({ episode_id: 'a', local_url: '/a.mp3' }))
    await started()
    await report(1700)
    now += 20_000

    await play(anEpisode({ episode_id: 'b', local_url: '/b.mp3' }))
    await started()
    expect(requestsTo(SAVE)).toHaveLength(1)

    await report(2)
    expect(requestsTo(SAVE).map((r) => r.body)).toEqual([
        expect.objectContaining({ podcastEpisodeId: 'a', time: 1700 }),
        expect.objectContaining({ podcastEpisodeId: 'b', time: 2 }),
    ])
})

it('keeps playing in the background, with the episode on the lock screen', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    await play(anEpisode({ name: 'Folge 7', local_url: '/a.mp3', local_image_url: 'https://pod.example/7.jpg' }))
    await started()

    expect(mockSetAudioMode).toHaveBeenCalledWith(
        expect.objectContaining({ shouldPlayInBackground: true, interruptionMode: 'doNotMix' }),
    )
    expect(mockPlayer.setActiveForLockScreen).toHaveBeenCalledWith(
        true,
        { title: 'Folge 7', artist: aPodcast().name, artworkUrl: 'https://pod.example/7.jpg' },
        { showSeekForward: true, showSeekBackward: true },
    )
})

it('shows no artwork on the lock screen rather than something that is not a URL', () => {
    const record = { podcastEpisode: anEpisode({ local_image_url: '' }), podcast: aPodcast({ image_url: '' }) }

    expect(lockScreenMetadata(record as never)).not.toHaveProperty('artworkUrl')
})

it('starts on Android without a timer, because none runs in the background', async () => {
    jest.replaceProperty(Platform, 'OS', 'android')
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await play(anEpisode({ local_url: '/a.mp3' }))
    await act(flush)

    expect(mockPlayer.play).toHaveBeenCalledTimes(1)
})

it('shows the pause made on the lock screen, and the resume', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    await play(anEpisode({ local_url: '/a.mp3' }))
    await started()

    // Still loading: not a pause.
    await report(0, false)
    expect(useStore.getState().isPlaying).toBe(true)

    await report(1)
    await report(5, false)
    expect(useStore.getState().isPlaying).toBe(false)
    await report(6)
    expect(useStore.getState().isPlaying).toBe(true)
})

it('leaves the lock screen while casting', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)

    await act(() =>
        useStore.getState().setCastSession({ session_id: 's', state: 'playing', position_secs: 0, volume: 1 } as never),
    )

    expect(mockPlayer.clearLockScreenControls).toHaveBeenCalled()
})

it('saves the progress at most every ten seconds while playing', async () => {
    let now = 1_000_000
    jest.spyOn(Date, 'now').mockImplementation(() => now)
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    await play(anEpisode({ episode_id: 'ep-1', local_url: '/a.mp3' }))
    await started()

    const tick = async (seconds: number) => {
        now += 1000
        await report(seconds)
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
    expect(mockPlayer.setPlaybackRate).toHaveBeenLastCalledWith(1.5)

    await act(() => useStore.getState().setPlaybackRate(2))
    expect(mockPlayer.setPlaybackRate).toHaveBeenLastCalledWith(2)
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
        expect(mockPlayer.pause).not.toHaveBeenCalled()

        now += 1_000
        await tick()
        expect(mockPlayer.pause).toHaveBeenCalledTimes(1)
        expect(useStore.getState().isPlaying).toBe(false)
        expect(useSleepTimer.getState().endsAt).toBeNull()
    })

    it('does not pause an episode resumed long after it ran out', async () => {
        await tick(false)
        now += 3_600_000
        await tick()

        expect(mockPlayer.pause).not.toHaveBeenCalled()
        expect(useSleepTimer.getState().endsAt).toBeNull()
    })
})

it('goes on with the next episode of the list when one ends', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    const item = (id: string) => ({
        podcastEpisode: anEpisode({ episode_id: id, local_url: `/${id}.mp3` }),
        podcast: aPodcast(),
    })
    await act(() => useStore.getState().playList([item('a'), item('b')], 0))
    await started()

    await act(async () => {
        mockAudio.setStatus({ currentTime: 1800, duration: 1800, playing: false, didJustFinish: true })
    })
    await started()

    expect(mockPlayer.source).toBe('https://pod.example/b.mp3?apiKey=key-1')
    expect(mockPlayer.play).toHaveBeenCalledTimes(2)
    expect(useStore.getState().upNext).toEqual([])
})

it('saves the very end when an episode finishes, however short ago the last save was', async () => {
    await renderWithProviders(<AudioProvider>{null}</AudioProvider>)
    await play(anEpisode({ episode_id: 'a', local_url: '/a.mp3' }))
    await started()
    await report(1200)
    const before = requestsTo(SAVE).length

    await act(async () => {
        mockAudio.setStatus({ currentTime: 1799, duration: 1800, playing: false, didJustFinish: true })
        await flush()
    })

    expect(
        requestsTo(SAVE)
            .slice(before)
            .map((request) => request.body),
    ).toEqual([{ podcastEpisodeId: 'a', time: 1800 }])
})
