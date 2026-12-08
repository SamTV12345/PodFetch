import { mockApi, requestsTo } from '@/test/api'
import { flush } from '@/test/fileSystem'
import { anEpisode } from '@/test/fixtures'
import { getNetworkStateAsync, setOnline } from '@/test/network'
import { offlineDB } from './offlineStore'
import { useStore } from './store'
import { syncService } from './syncService'

// Watch progress is written to real SQLite and synced against a fake
// server (a fetch router), so request shape, auth header and merging rules
// are checked end to end.

const SAVE = 'POST /api/v1/podcasts/episode'
const LOAD = 'GET /api/v1/podcasts/episode/{id}'

const loggedInWithBasicAuth = () =>
    useStore.setState({
        serverUrl: 'https://pod.example/',
        authType: 'basic',
        basicAuthUsername: 'anna',
        basicAuthPassword: 'geheim',
        oidcAccessToken: null,
    })

const localProgress = (episodeId: string, watchedTime: number, needsSync = true) =>
    offlineDB.saveWatchProgress({
        episodeId,
        podcastId: 'pod-1',
        watchedTime,
        totalTime: 60_000,
        updatedAt: new Date().toISOString(),
        syncedAt: null,
        needsSync,
    })

beforeEach(() => {
    loggedInWithBasicAuth()
    mockApi({ [SAVE]: { json: {} } })
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
    syncService.stopAutoSync()
    jest.useRealTimers()
    jest.restoreAllMocks()
})

describe('online check', () => {
    it('is online only when connected and the internet is reachable', async () => {
        expect(await syncService.isOnline()).toBe(true)

        getNetworkStateAsync.mockResolvedValueOnce({ isConnected: true, isInternetReachable: false })
        expect(await syncService.isOnline()).toBe(false)

        setOnline(false)
        expect(await syncService.isOnline()).toBe(false)
    })

    it('treats a failing network check as offline', async () => {
        getNetworkStateAsync.mockRejectedValueOnce(new Error('no permission'))

        expect(await syncService.isOnline()).toBe(false)
    })
})

describe('saving watch progress', () => {
    it('sends the position in seconds with basic auth and marks it synced', async () => {
        await syncService.saveWatchProgress(anEpisode({ episode_id: 'e1' }), 90_999, 1_800_000)
        await flush()

        const [request] = requestsTo(SAVE)
        expect(request.url).toBe('https://pod.example/api/v1/podcasts/episode')
        expect(request.body).toEqual({ podcastEpisodeId: 'e1', time: 90 })
        expect(request.headers.get('Authorization')).toBe(`Basic ${btoa('anna:geheim')}`)
        expect((await offlineDB.getWatchProgress('e1'))?.needsSync).toBe(false)
    })

    it('authenticates with the OIDC access token', async () => {
        useStore.setState({ authType: 'oidc', oidcAccessToken: 'token-xyz' })

        await syncService.saveWatchProgress(anEpisode({ episode_id: 'e1' }), 1000, 2000)
        await flush()

        expect(requestsTo(SAVE)[0].headers.get('Authorization')).toBe('Bearer token-xyz')
    })

    it('keeps the progress on the device while offline', async () => {
        setOnline(false)

        await syncService.saveWatchProgress(anEpisode({ episode_id: 'e1' }), 5000, 60_000)
        await flush()

        expect(requestsTo(SAVE)).toEqual([])
        expect(await offlineDB.getWatchProgress('e1')).toEqual(
            expect.objectContaining({ watchedTime: 5000, needsSync: true }),
        )
        expect(await syncService.getPendingSyncCount()).toBe(1)
    })

    it('keeps the progress for later when the server rejects it', async () => {
        mockApi({ [SAVE]: { status: 500, json: { error: 'boom' } } })

        await syncService.saveWatchProgress(anEpisode({ episode_id: 'e1' }), 5000, 60_000)
        await flush()

        expect(requestsTo(SAVE)).toHaveLength(1)
        expect((await offlineDB.getWatchProgress('e1'))?.needsSync).toBe(true)
    })

    it('stays local without a configured server', async () => {
        useStore.setState({ serverUrl: null })

        await syncService.saveWatchProgress(anEpisode({ episode_id: 'e1' }), 5000, 60_000)
        await flush()

        expect(requestsTo(SAVE)).toEqual([])
        expect(await syncService.getPendingSyncCount()).toBe(1)
    })
})

describe('syncing everything', () => {
    it('uploads every pending entry and counts what worked', async () => {
        await localProgress('ok-1', 1000)
        await localProgress('ok-2', 2000)
        await localProgress('broken', 3000)
        await localProgress('already-synced', 4000, false)
        mockApi({
            [SAVE]: (request) =>
                (request.body as { podcastEpisodeId: string }).podcastEpisodeId === 'broken'
                    ? { status: 500, json: {} }
                    : { json: {} },
        })

        const result = await syncService.syncAllProgress()

        expect(result).toEqual({ success: false, syncedItems: 2, failedItems: 1, errors: ['Failed to sync broken'] })
        expect(
            requestsTo(SAVE)
                .map((r) => (r.body as { podcastEpisodeId: string }).podcastEpisodeId)
                .sort(),
        ).toEqual(['broken', 'ok-1', 'ok-2'])
        expect(await syncService.getPendingSyncCount()).toBe(1)
    })

    it('succeeds with nothing to do', async () => {
        expect(await syncService.syncAllProgress()).toEqual({
            success: true,
            syncedItems: 0,
            failedItems: 0,
            errors: [],
        })
    })

    it('does nothing while offline and can sync again later', async () => {
        await localProgress('e1', 1000)
        setOnline(false)

        const result = await syncService.syncAllProgress()

        expect(result).toEqual(expect.objectContaining({ success: false, errors: ['Device is offline'] }))
        expect(requestsTo(SAVE)).toEqual([])
        expect(syncService.isSyncInProgress()).toBe(false)

        setOnline(true)
        expect((await syncService.syncAllProgress()).syncedItems).toBe(1)
    })

    it('refuses to run twice at the same time', async () => {
        await localProgress('e1', 1000)

        // Both start in the same tick, like the initial auto sync and the first interval check.
        const first = syncService.syncAllProgress()
        expect(syncService.isSyncInProgress()).toBe(true)
        const second = await syncService.syncAllProgress()

        expect(second.errors).toEqual(['Sync already in progress'])
        expect((await first).syncedItems).toBe(1)
        expect(syncService.isSyncInProgress()).toBe(false)
        expect(requestsTo(SAVE)).toHaveLength(1)
    })
})

describe('pulling progress from the server', () => {
    it('takes the server position (seconds) and stores it as synced', async () => {
        mockApi({ [LOAD]: { json: { position: 120, total: 1800 } } })

        const progress = await syncService.pullProgressFromServer('e1', 'pod-1')

        expect(progress).toEqual(
            expect.objectContaining({
                episodeId: 'e1',
                podcastId: 'pod-1',
                watchedTime: 120_000,
                totalTime: 1_800_000,
            }),
        )
        expect(await offlineDB.getWatchProgress('e1')).toEqual(
            expect.objectContaining({ watchedTime: 120_000, needsSync: false }),
        )
    })

    it('keeps local progress that has not reached the server yet', async () => {
        await localProgress('e1', 300_000)
        mockApi({ [LOAD]: { json: { position: 10, total: 1800 } } })

        const progress = await syncService.pullProgressFromServer('e1')

        expect(progress?.watchedTime).toBe(300_000)
        expect((await offlineDB.getWatchProgress('e1'))?.watchedTime).toBe(300_000)
    })

    it('replaces already synced local progress with the server state', async () => {
        await localProgress('e1', 5000, false)
        mockApi({ [LOAD]: { json: { position: 600, total: 1800 } } })

        const progress = await syncService.pullProgressFromServer('e1')

        expect(progress).toEqual(expect.objectContaining({ watchedTime: 600_000, podcastId: 'pod-1' }))
    })

    it('falls back to the device when offline, without asking the server', async () => {
        await localProgress('e1', 7000, false)
        setOnline(false)

        expect((await syncService.pullProgressFromServer('e1'))?.watchedTime).toBe(7000)
        expect(requestsTo(LOAD)).toEqual([])
    })

    it('falls back to the device when the server fails', async () => {
        await localProgress('e1', 7000, false)
        mockApi({ [LOAD]: { status: 500, json: {} } })

        expect((await syncService.pullProgressFromServer('e1'))?.watchedTime).toBe(7000)
    })

    it('returns null when neither server nor device know the episode', async () => {
        mockApi({ [LOAD]: { status: 404, json: {} } })

        expect(await syncService.pullProgressFromServer('unknown')).toBeNull()
    })
})

describe('online status and auto sync', () => {
    it('tells a new subscriber the current status and stops after unsubscribing', async () => {
        const listener = jest.fn()

        const unsubscribe = syncService.subscribeToOnlineStatus(listener)
        await flush()
        unsubscribe()

        expect(listener).toHaveBeenCalledWith(true)
    })

    it('syncs when the device comes back online and tells the listeners', async () => {
        jest.useFakeTimers()
        setOnline(false)
        await localProgress('e1', 1000)
        const listener = jest.fn()
        const unsubscribe = syncService.subscribeToOnlineStatus(listener)

        syncService.startAutoSync(1000)
        await jest.advanceTimersByTimeAsync(1000)
        expect(listener).toHaveBeenLastCalledWith(false)
        expect(requestsTo(SAVE)).toEqual([])

        setOnline(true)
        await jest.advanceTimersByTimeAsync(1000)

        expect(listener).toHaveBeenLastCalledWith(true)
        expect(requestsTo(SAVE)).toHaveLength(1)
        expect(await syncService.getPendingSyncCount()).toBe(0)
        unsubscribe()
    })

    it('stops checking after stopAutoSync', async () => {
        jest.useFakeTimers()
        syncService.startAutoSync(1000)
        await jest.advanceTimersByTimeAsync(0)
        getNetworkStateAsync.mockClear()

        syncService.stopAutoSync()
        await jest.advanceTimersByTimeAsync(5000)

        expect(getNetworkStateAsync).not.toHaveBeenCalled()
    })
})
