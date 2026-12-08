import { act, fireEvent, screen } from '@testing-library/react-native'
import { offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { flush } from '@/test/fileSystem'
import { setOnline } from '@/test/network'
import { renderWithProviders } from '@/test/render'
import { OfflineIndicator } from './OfflineIndicator'

const pending = (episodeId: string) =>
    offlineDB.saveWatchProgress({
        episodeId,
        podcastId: 'pod-1',
        watchedTime: 1000,
        totalTime: 60_000,
        updatedAt: new Date().toISOString(),
        syncedAt: null,
        needsSync: true,
    })

const settle = () =>
    act(async () => {
        await flush()
        await flush()
    })

beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    mockApi({ 'POST /api/v1/podcasts/episode': { json: {} } })
})

it('stays hidden while online with nothing to sync', async () => {
    await renderWithProviders(<OfflineIndicator />)
    await settle()

    expect(screen.queryByText('online')).toBeNull()
    expect(screen.queryByText('offline')).toBeNull()
})

it('warns when offline and explains that progress is synced later', async () => {
    setOnline(false)

    await renderWithProviders(<OfflineIndicator />)
    await settle()

    expect(screen.getByText('offline')).toBeOnTheScreen()
    expect(screen.getByText('offline-sync-hint')).toBeOnTheScreen()
    expect(screen.getByTestId('icon-cloud-offline-outline')).toBeOnTheScreen()
})

it('counts pending progress and syncs it on tap', async () => {
    await pending('e1')
    await pending('e2')

    await renderWithProviders(<OfflineIndicator />)
    await settle()
    expect(screen.getByText('sync-pending-items:2')).toBeOnTheScreen()

    await fireEvent.press(screen.getByText('online'))
    await settle()

    expect(requestsTo('POST /api/v1/podcasts/episode')).toHaveLength(2)
    expect(screen.queryByText('online')).toBeNull()
})

it('leaves pending items to the screen when no sync button is wanted', async () => {
    await pending('e1')

    await renderWithProviders(<OfflineIndicator showSyncButton={false} />)
    await settle()

    expect(screen.queryByText('online')).toBeNull()
})
