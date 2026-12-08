import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Linking } from 'react-native'
import EpisodeDetailScreen from '@/app/episodes/[id]/index'
import { offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { mockApi, requests } from '@/test/api'
import { files } from '@/test/fileSystem'
import { renderWithProviders } from '@/test/render'

const WATCH = 'GET /api/v1/podcasts/episode/{id}'

const downloaded = async (localPath = 'file:///documents/episodes/ep-1.mp3') => {
    files.set(localPath, 5 * 1024 * 1024)
    await offlineDB.saveDownloadedEpisode({
        episodeId: 'ep-1',
        podcastId: 'pod-1',
        name: 'Folge 1',
        localPath,
        originalUrl: 'https://cdn.example/ep-1.mp3',
        imageUrl: 'https://cdn.example/ep-1.jpg',
        totalTime: 1800,
        downloadedAt: '2026-01-01T10:00:00Z',
        fileSize: 5 * 1024 * 1024,
        podcastName: 'Der Podcast',
        podcastImageUrl: '',
    })
}

const listenedOffline = (seconds: number) =>
    offlineDB.saveWatchProgress({
        episodeId: 'ep-1',
        podcastId: 'pod-1',
        watchedTime: seconds * 1000,
        totalTime: 1800 * 1000,
        updatedAt: new Date().toISOString(),
        syncedAt: null,
        needsSync: true,
    })

const serverHistory = (position: number) => ({
    podcast: 'https://feed.example/rss',
    episode: 'https://cdn.example/ep-1.mp3',
    timestamp: '2026-01-01T10:00:00Z',
    guid: 'ep-1',
    action: 'play',
    started: 0,
    position,
    total: 1800,
    device: 'web',
})

beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'ep-1' })
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        offlineMode: false,
        podcastEpisodeRecord: undefined,
        audioPlayer: undefined,
        isPlaying: false,
    })
})

it('shows a downloaded episode with podcast, length and size', async () => {
    await downloaded()
    mockApi({ [WATCH]: { status: 404, json: {} } })

    await renderWithProviders(<EpisodeDetailScreen />)

    expect(await screen.findByText('Folge 1')).toBeOnTheScreen()
    expect(screen.getByText('Der Podcast')).toBeOnTheScreen()
    expect(screen.getByText('5 MB')).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'play' })).toBeOnTheScreen()
})

it('plays the local file from the start when it was never played', async () => {
    await downloaded()
    mockApi({ [WATCH]: { status: 404, json: {} } })
    await renderWithProviders(<EpisodeDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'play' }))

    const record = useStore.getState().podcastEpisodeRecord
    expect(record?.podcastEpisode).toMatchObject({
        episode_id: 'ep-1',
        url: 'file:///documents/episodes/ep-1.mp3',
        local_url: 'file:///documents/episodes/ep-1.mp3',
    })
    expect(record?.episode.position).toBe(0)
})

it('resumes where the listener got furthest, even when the server lags behind', async () => {
    await downloaded()
    await listenedOffline(600)
    mockApi({ [WATCH]: { json: serverHistory(120) } })
    await renderWithProviders(<EpisodeDetailScreen />)

    expect(await screen.findByRole('button', { name: 'resume' })).toBeOnTheScreen()
    await waitFor(() => expect(screen.getByText(/^10:00/)).toBeOnTheScreen())
    await fireEvent.press(screen.getByRole('button', { name: 'resume' }))

    expect(useStore.getState().podcastEpisodeRecord?.episode.position).toBe(600)
})

it('takes the server position when it is further, e.g. after listening on the web', async () => {
    await downloaded()
    await listenedOffline(60)
    mockApi({ [WATCH]: { json: serverHistory(900) } })
    await renderWithProviders(<EpisodeDetailScreen />)

    await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ now: 50 }))
    await fireEvent.press(screen.getByRole('button', { name: 'resume' }))

    expect(useStore.getState().podcastEpisodeRecord?.episode.position).toBe(900)
})

it('pauses and resumes when it is the episode already playing', async () => {
    await downloaded()
    mockApi({ [WATCH]: { status: 404, json: {} } })
    const player = { play: jest.fn(), pause: jest.fn() }
    await renderWithProviders(<EpisodeDetailScreen />)
    await fireEvent.press(await screen.findByRole('button', { name: 'play' }))
    useStore.setState({ audioPlayer: player as never, isPlaying: true })

    await fireEvent.press(await screen.findByRole('button', { name: 'pause' }))

    expect(player.pause).toHaveBeenCalled()
    expect(useStore.getState().isPlaying).toBe(false)
})

it('offers to watch video episodes in the video player', async () => {
    await downloaded('file:///documents/episodes/ep-1.mp4')
    mockApi({ [WATCH]: { status: 404, json: {} } })
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true)
    await renderWithProviders(<EpisodeDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'watch-video' }))

    expect(openURL).toHaveBeenCalledWith('file:///documents/episodes/ep-1.mp4')
})

it('asks to download first when the episode is not on the device', async () => {
    mockApi({ [WATCH]: { json: serverHistory(0) } })
    await renderWithProviders(<EpisodeDetailScreen />)

    expect(await screen.findByText('episode-download-first-message')).toBeOnTheScreen()
    // The header and the empty state both lead back.
    const backButtons = screen.getAllByRole('button', { name: 'back' })
    await fireEvent.press(backButtons[backButtons.length - 1])
    expect(router.back).toHaveBeenCalled()
})

it('works offline without asking the server', async () => {
    useStore.setState({ offlineMode: true })
    await downloaded()

    await renderWithProviders(<EpisodeDetailScreen />)

    expect(await screen.findByText('Folge 1')).toBeOnTheScreen()
    expect(screen.getByText('offline')).toBeOnTheScreen()
    expect(requests).toEqual([])
})
