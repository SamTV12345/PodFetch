import { type DownloadedEpisode, offlineDB } from './offlineStore'

// The SQL runs for real (node:sqlite in memory), so ON CONFLICT, ORDER BY
// and aggregates are tested as SQLite on the device would execute them.

const progress = (episodeId: string, watchedTime: number, needsSync = true) => ({
    episodeId,
    podcastId: 'p1',
    watchedTime,
    totalTime: 60_000,
    updatedAt: '2026-01-01T00:00:00.000Z',
    syncedAt: null,
    needsSync,
})

const download = (episodeId: string, overrides: Partial<DownloadedEpisode> = {}): Omit<DownloadedEpisode, 'id'> => ({
    episodeId,
    podcastId: 'p1',
    name: `Episode ${episodeId}`,
    localPath: `file:///documents/podcasts/${episodeId}.mp3`,
    originalUrl: `https://cdn.example/${episodeId}.mp3`,
    imageUrl: 'https://cdn.example/cover.jpg',
    totalTime: 1800,
    downloadedAt: '2026-01-01T00:00:00.000Z',
    fileSize: 1000,
    podcastName: 'Podcast',
    podcastImageUrl: 'https://cdn.example/podcast.jpg',
    ...overrides,
})

describe('watch progress', () => {
    it('returns null for an episode that was never played', async () => {
        expect(await offlineDB.getWatchProgress('unknown')).toBeNull()
    })

    it('stores progress and maps it back to camelCase', async () => {
        await offlineDB.saveWatchProgress(progress('e1', 12_000))

        expect(await offlineDB.getWatchProgress('e1')).toEqual(
            expect.objectContaining({ episodeId: 'e1', podcastId: 'p1', watchedTime: 12_000, needsSync: true }),
        )
    })

    it('updates the existing row instead of adding a second one', async () => {
        await offlineDB.saveWatchProgress(progress('e1', 12_000))
        await offlineDB.saveWatchProgress(progress('e1', 30_000))

        expect((await offlineDB.getWatchProgress('e1'))?.watchedTime).toBe(30_000)
        expect(await offlineDB.getUnsyncedProgress()).toHaveLength(1)
    })

    it('lists only progress that still has to go to the server', async () => {
        await offlineDB.saveWatchProgress(progress('e1', 1000))
        await offlineDB.saveWatchProgress(progress('e2', 2000, false))

        expect((await offlineDB.getUnsyncedProgress()).map((p) => p.episodeId)).toEqual(['e1'])
    })

    it('marks progress as synced with a timestamp', async () => {
        await offlineDB.saveWatchProgress(progress('e1', 1000))

        await offlineDB.markProgressSynced('e1')

        const stored = await offlineDB.getWatchProgress('e1')
        expect(stored?.needsSync).toBe(false)
        expect(stored?.syncedAt).toEqual(expect.any(String))
        expect(await offlineDB.getUnsyncedProgress()).toEqual([])
    })

    it('needs a sync again when the episode is played further after syncing', async () => {
        await offlineDB.saveWatchProgress(progress('e1', 1000))
        await offlineDB.markProgressSynced('e1')

        await offlineDB.saveWatchProgress(progress('e1', 5000))

        expect(await offlineDB.getUnsyncedProgress()).toEqual([expect.objectContaining({ watchedTime: 5000 })])
    })
})

describe('downloaded episodes', () => {
    it('knows whether an episode is downloaded', async () => {
        await offlineDB.saveDownloadedEpisode(download('e1'))

        expect(await offlineDB.isEpisodeDownloaded('e1')).toBe(true)
        expect(await offlineDB.isEpisodeDownloaded('e2')).toBe(false)
        expect(await offlineDB.getDownloadedEpisode('e1')).toEqual(
            expect.objectContaining({ name: 'Episode e1', fileSize: 1000, podcastName: 'Podcast' }),
        )
    })

    it('replaces path and size when an episode is downloaded again', async () => {
        await offlineDB.saveDownloadedEpisode(download('e1'))
        await offlineDB.saveDownloadedEpisode(download('e1', { localPath: 'file:///new.mp3', fileSize: 4096 }))

        expect(await offlineDB.getDownloadCount()).toBe(1)
        expect(await offlineDB.getDownloadedEpisode('e1')).toEqual(
            expect.objectContaining({ localPath: 'file:///new.mp3', fileSize: 4096 }),
        )
    })

    it('lists the newest download first', async () => {
        await offlineDB.saveDownloadedEpisode(download('old', { downloadedAt: '2026-01-01T00:00:00.000Z' }))
        await offlineDB.saveDownloadedEpisode(download('new', { downloadedAt: '2026-03-01T00:00:00.000Z' }))
        await offlineDB.saveDownloadedEpisode(download('mid', { downloadedAt: '2026-02-01T00:00:00.000Z' }))

        expect((await offlineDB.getAllDownloadedEpisodes()).map((e) => e.episodeId)).toEqual(['new', 'mid', 'old'])
    })

    it('filters downloads by podcast', async () => {
        await offlineDB.saveDownloadedEpisode(download('a', { podcastId: 'p1' }))
        await offlineDB.saveDownloadedEpisode(download('b', { podcastId: 'p2' }))

        expect((await offlineDB.getDownloadedEpisodesByPodcast('p2')).map((e) => e.episodeId)).toEqual(['b'])
    })

    it('sums up the size of all downloads, 0 when there are none', async () => {
        expect(await offlineDB.getTotalDownloadSize()).toBe(0)

        await offlineDB.saveDownloadedEpisode(download('a', { fileSize: 1500 }))
        await offlineDB.saveDownloadedEpisode(download('b', { fileSize: 2500 }))

        expect(await offlineDB.getTotalDownloadSize()).toBe(4000)
        expect(await offlineDB.getDownloadCount()).toBe(2)
    })

    it('forgets a deleted download', async () => {
        await offlineDB.saveDownloadedEpisode(download('e1'))

        await offlineDB.deleteDownloadedEpisode('e1')

        expect(await offlineDB.getDownloadedEpisode('e1')).toBeNull()
        expect(await offlineDB.getTotalDownloadSize()).toBe(0)
    })
})

describe('sync queue', () => {
    const enqueue = (createdAt: string) =>
        offlineDB.addToSyncQueue({ type: 'watchtime', payload: JSON.stringify({ createdAt }), createdAt })

    it('hands out queued items oldest first', async () => {
        await enqueue('2026-01-02T00:00:00.000Z')
        await enqueue('2026-01-01T00:00:00.000Z')

        const queue = await offlineDB.getSyncQueue()
        expect(queue.map((item) => item.createdAt)).toEqual(['2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z'])
        expect(queue[0]).toEqual(expect.objectContaining({ attempts: 0, lastAttempt: null, error: null }))
    })

    it('removes an item once it was sent', async () => {
        await enqueue('2026-01-01T00:00:00.000Z')
        const [item] = await offlineDB.getSyncQueue()

        await offlineDB.updateSyncQueueItem(item.id ?? -1, true)

        expect(await offlineDB.getSyncQueue()).toEqual([])
    })

    it('keeps a failed item and counts the attempts with the last error', async () => {
        await enqueue('2026-01-01T00:00:00.000Z')
        const [item] = await offlineDB.getSyncQueue()

        await offlineDB.updateSyncQueueItem(item.id ?? -1, false, 'timeout')
        await offlineDB.updateSyncQueueItem(item.id ?? -1, false, 'server error')

        const [retried] = await offlineDB.getSyncQueue()
        expect(retried).toEqual(expect.objectContaining({ attempts: 2, error: 'server error' }))
        expect(retried.lastAttempt).toEqual(expect.any(String))
    })

    it('can be cleared', async () => {
        await enqueue('2026-01-01T00:00:00.000Z')
        await enqueue('2026-01-02T00:00:00.000Z')

        await offlineDB.clearSyncQueue()

        expect(await offlineDB.getSyncQueue()).toEqual([])
    })
})
