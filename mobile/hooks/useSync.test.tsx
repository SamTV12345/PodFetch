import { act, renderHook, waitFor } from '@testing-library/react-native'
import { offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { syncService } from '@/store/syncService'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode } from '@/test/fixtures'
import { setOnline } from '@/test/network'
import { queryWrapper } from '@/test/render'
import { useAutoSync, useSync, useWatchProgress } from './useSync'

// Hooks on top of the real sync service, SQLite and a fake server.

const SAVE = 'POST /api/v1/podcasts/episode'

const pending = (episodeId: string, watchedTime: number) =>
    offlineDB.saveWatchProgress({
        episodeId,
        podcastId: 'pod-1',
        watchedTime,
        totalTime: 60_000,
        updatedAt: new Date().toISOString(),
        syncedAt: null,
        needsSync: true,
    })

beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    mockApi({ [SAVE]: { json: {} } })
    jest.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
    syncService.stopAutoSync()
    jest.useRealTimers()
    jest.restoreAllMocks()
})

describe('useWatchProgress', () => {
    it('loads the progress stored on the device', async () => {
        await pending('e1', 15_000)

        const { result } = await renderHook(() => useWatchProgress('e1'), { wrapper: queryWrapper() })

        await waitFor(() => expect(result.current.isLoading).toBe(false))
        expect(result.current.watchedTimeMs).toBe(15_000)
        expect(result.current.progressPercent).toBe(25)
    })

    it('has nothing to load without an episode', async () => {
        const { result } = await renderHook(() => useWatchProgress(undefined), { wrapper: queryWrapper() })

        expect(result.current).toMatchObject({ isLoading: false, progress: null, progressPercent: 0 })
    })

    it('saves at most every five seconds while playing', async () => {
        jest.useFakeTimers({ now: new Date('2026-06-01T12:00:00Z') })
        const episode = anEpisode({ episode_id: 'e1' })
        const { result } = await renderHook(() => useWatchProgress('e1'), { wrapper: queryWrapper() })

        await act(() => result.current.saveProgress(episode, 1000, 60_000))
        await act(() => result.current.saveProgress(episode, 2000, 60_000))
        jest.setSystemTime(Date.now() + 5000)
        await act(() => result.current.saveProgress(episode, 6000, 60_000))
        await act(() => jest.advanceTimersByTimeAsync(0))

        expect(requestsTo(SAVE).map((r) => (r.body as { time: number }).time)).toEqual([1, 6])
        expect(result.current.watchedTimeMs).toBe(6000)
        expect((await offlineDB.getWatchProgress('e1'))?.watchedTime).toBe(6000)
    })

    it('pulls the position from the server', async () => {
        mockApi({ 'GET /api/v1/podcasts/episode/{id}': { json: { position: 30, total: 60 } } })
        const { result } = await renderHook(() => useWatchProgress('e1'), { wrapper: queryWrapper() })

        await act(async () => {
            await result.current.pullProgress()
        })

        // The pulled position reaches the hook with its next render.
        await waitFor(() => expect(result.current.watchedTimeMs).toBe(30_000))
        expect(result.current.progressPercent).toBe(50)
    })
})

describe('useSync', () => {
    it('shows what is pending and uploads it on demand', async () => {
        await pending('e1', 1000)
        await pending('e2', 2000)
        const { result } = await renderHook(() => useSync(), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.pendingCount).toBe(2))

        await act(async () => {
            await result.current.syncAll()
        })

        expect(result.current.pendingCount).toBe(0)
        expect(result.current.lastResult).toEqual(expect.objectContaining({ success: true, syncedItems: 2 }))
        expect(result.current.isSyncing).toBe(false)
    })

    it('reports why nothing was synced while offline', async () => {
        await pending('e1', 1000)
        setOnline(false)
        const { result } = await renderHook(() => useSync(), { wrapper: queryWrapper() })

        await act(async () => {
            await result.current.syncAll()
        })

        await waitFor(() => expect(result.current.lastResult?.errors).toEqual(['Device is offline']))
        expect(result.current.pendingCount).toBe(1)
    })

    it('picks up progress saved elsewhere on refresh', async () => {
        const { result } = await renderHook(() => useSync(), { wrapper: queryWrapper() })
        await pending('e1', 1000)

        await act(() => result.current.refresh())

        await waitFor(() => expect(result.current.pendingCount).toBe(1))
    })
})

it('useAutoSync syncs while mounted and stops when unmounted', async () => {
    const start = jest.spyOn(syncService, 'startAutoSync')
    const stop = jest.spyOn(syncService, 'stopAutoSync')

    const { unmount } = await renderHook(() => useAutoSync(10_000), { wrapper: queryWrapper() })
    expect(start).toHaveBeenCalledWith(10_000)

    await unmount()
    expect(stop).toHaveBeenCalled()
})
