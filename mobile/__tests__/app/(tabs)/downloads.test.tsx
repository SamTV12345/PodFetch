import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native'
import { router } from 'expo-router'
import { Alert, type AlertButton } from 'react-native'
import DownloadsScreen from '@/app/(tabs)/downloads'
import { offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { files, flush } from '@/test/fileSystem'
import { renderWithProviders } from '@/test/render'

// The screen reads downloads from real SQLite; files live in the fake file system.

const downloaded = async (episodeId: string, name: string, fileSize: number, downloadedAt: string) => {
    const localPath = `file:///documents/episodes/${episodeId}.mp3`
    files.set(localPath, fileSize)
    await offlineDB.saveDownloadedEpisode({
        episodeId,
        podcastId: 'pod-1',
        name,
        localPath,
        originalUrl: `https://cdn.example/${episodeId}.mp3`,
        imageUrl: '',
        totalTime: 1800,
        downloadedAt,
        fileSize,
        podcastName: 'Der Podcast',
        podcastImageUrl: 'https://cdn.example/podcast.jpg',
    })
}

const answerAlert = async (alert: jest.SpyInstance, label: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[]
    await act(async () => {
        await buttons.find((button) => button.text === label)?.onPress?.()
        await flush()
    })
}

let alert: jest.SpyInstance
beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none', offlineMode: false })
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('explains how to download when nothing is downloaded yet', async () => {
    await renderWithProviders(<DownloadsScreen />)

    expect(await screen.findByText('no-downloads')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'delete-all' })).toBeNull()
})

it('lists downloads, newest first, with their total size', async () => {
    await downloaded('old', 'Alte Folge', 1024 * 1024, '2026-01-01T10:00:00Z')
    await downloaded('new', 'Neue Folge', 2 * 1024 * 1024, '2026-02-01T10:00:00Z')

    await renderWithProviders(<DownloadsScreen />)

    await screen.findByText('Neue Folge')
    const names = screen.getAllByText(/Folge$/).map((node) => node.props.children)
    expect(names).toEqual(['Neue Folge', 'Alte Folge'])
    expect(screen.getByText(/downloads-count:2/)).toHaveTextContent('downloads-count:2 · 3 MB')
})

it('opens the episode on tap', async () => {
    await downloaded('e1', 'Folge 1', 1000, '2026-01-01T10:00:00Z')
    await renderWithProviders(<DownloadsScreen />)

    await fireEvent.press(await screen.findByText('Folge 1'))

    expect(router.push).toHaveBeenCalledWith('/episodes/e1')
})

it('deletes a single episode after asking', async () => {
    await downloaded('e1', 'Folge 1', 1000, '2026-01-01T10:00:00Z')
    await downloaded('e2', 'Folge 2', 1000, '2026-01-02T10:00:00Z')
    await renderWithProviders(<DownloadsScreen />)
    const row = await screen.findByRole('button', { name: /^Folge 1/ })

    await fireEvent.press(within(row).getByRole('button', { name: 'delete' }))
    expect(alert).toHaveBeenCalledWith('download-delete-title', 'download-delete-episode-confirm', expect.any(Array))
    await answerAlert(alert, 'delete')

    await waitFor(() => expect(screen.queryByText('Folge 1')).toBeNull())
    expect(screen.getByText('Folge 2')).toBeOnTheScreen()
    expect(files.has('file:///documents/episodes/e1.mp3')).toBe(false)
})

it('keeps everything when deleting all is cancelled, and deletes all when confirmed', async () => {
    await downloaded('e1', 'Folge 1', 1000, '2026-01-01T10:00:00Z')
    await downloaded('e2', 'Folge 2', 1000, '2026-01-02T10:00:00Z')
    await renderWithProviders(<DownloadsScreen />)
    await screen.findByText('Folge 1')

    await fireEvent.press(screen.getByRole('button', { name: 'delete-all' }))
    expect(alert).toHaveBeenCalledWith(
        'downloads-delete-all-title',
        'downloads-delete-all-message:2',
        expect.any(Array),
    )
    await answerAlert(alert, 'cancel')
    expect(screen.getByText('Folge 1')).toBeOnTheScreen()

    await fireEvent.press(screen.getByRole('button', { name: 'delete-all' }))
    await answerAlert(alert, 'delete-all')

    expect(await screen.findByText('no-downloads')).toBeOnTheScreen()
    expect(files.size).toBe(0)
})

it('reminds that only downloads play in offline mode', async () => {
    useStore.setState({ offlineMode: true })

    await renderWithProviders(<DownloadsScreen />)

    expect(await screen.findByText('offline-downloads-only')).toBeOnTheScreen()
})

it('offers to upload progress that was saved offline', async () => {
    mockApi({ 'POST /api/v1/podcasts/episode': { json: {} } })
    await offlineDB.saveWatchProgress({
        episodeId: 'e1',
        podcastId: 'pod-1',
        watchedTime: 60_000,
        totalTime: 600_000,
        updatedAt: new Date().toISOString(),
        syncedAt: null,
        needsSync: true,
    })
    await renderWithProviders(<DownloadsScreen />)

    await fireEvent.press(await screen.findByText('sync-progress-items:1'))

    await waitFor(() => expect(screen.queryByText('sync-progress-items:1')).toBeNull())
    expect(requestsTo('POST /api/v1/podcasts/episode')[0].body).toEqual({ podcastEpisodeId: 'e1', time: 60 })
})
