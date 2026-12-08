import { downloads, files, flush } from '@/test/fileSystem'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { type DownloadProgress, downloadManager } from './downloadManager'
import { offlineDB } from './offlineStore'
import { useStore } from './store'

// The download manager runs against real SQLite and an in-memory file
// system whose downloads the test finishes, fails or pauses.

let nextId = 0
/** The manager is a singleton that remembers statuses, so every test gets fresh ids. */
const freshEpisode = (overrides: Parameters<typeof anEpisode>[0] = {}) =>
    anEpisode({ episode_id: `episode-${++nextId}`, ...overrides })

const start = (episode = freshEpisode()) => {
    const done = downloadManager.downloadEpisode(episode, aPodcast())
    return { episode, done }
}

/** Waits until the manager has asked the file system for the download. */
const waitForDownload = async () => {
    for (let i = 0; i < 10 && downloads.length === 0; i++) await flush()
    const download = downloads.at(-1)
    if (!download) throw new Error('no download started')
    return download
}

beforeEach(() => {
    useStore.setState({ serverUrl: null, authType: 'none', userApiKey: null })
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

describe('downloading an episode', () => {
    it('stores the file under a safe name and records it for offline use', async () => {
        const { episode, done } = start(freshEpisode({ episode_id: 'ep/1 ü', name: 'Pilotfolge', total_time: 3600 }))

        const download = await waitForDownload()
        expect(download.path).toBe('file:///documents/episodes/ep_1__.mp3')
        await download.finish(4096)
        await done

        expect(await offlineDB.getDownloadedEpisode(episode.episode_id)).toEqual(
            expect.objectContaining({
                name: 'Pilotfolge',
                localPath: download.path,
                fileSize: 4096,
                totalTime: 3600,
                podcastName: 'Der Podcast',
                originalUrl: episode.url,
            }),
        )
        expect(await downloadManager.isDownloaded(episode.episode_id)).toBe(true)
        expect(await downloadManager.getLocalPath(episode.episode_id)).toBe(download.path)
    })

    it('keeps the file extension of the source and ignores query strings', async () => {
        start(freshEpisode({ url: 'https://cdn.example/folge.M4A?token=abc' }))

        expect((await waitForDownload()).path).toMatch(/\.m4a$/)
    })

    it('falls back to mp3 when the url has no usable extension', async () => {
        start(freshEpisode({ url: 'https://cdn.example/stream?id=1' }))

        expect((await waitForDownload()).path).toMatch(/\.mp3$/)
    })

    it('reports pending, downloading with progress and completed', async () => {
        const episode = freshEpisode()
        const statuses: DownloadProgress[] = []
        const unsubscribe = downloadManager.subscribeToProgress(episode.episode_id, (p) => statuses.push({ ...p }))

        const { done } = start(episode)
        const download = await waitForDownload()
        expect(downloadManager.isDownloading(episode.episode_id)).toBe(true)
        download.reportProgress(250, 1000)
        await download.finish(1000)
        await done
        unsubscribe()

        expect(statuses.map((s) => s.status)).toEqual(['pending', 'downloading', 'downloading', 'completed'])
        expect(statuses[2]).toEqual(expect.objectContaining({ progress: 0.25, downloadedBytes: 250, totalBytes: 1000 }))
        expect(statuses.at(-1)).toEqual(expect.objectContaining({ progress: 1, totalBytes: 1000 }))
        expect(downloadManager.isDownloading(episode.episode_id)).toBe(false)
    })

    it('reports 0 progress while the server sends no content length', async () => {
        const episode = freshEpisode()
        const { done } = start(episode)
        const download = await waitForDownload()

        download.reportProgress(500, 0)

        expect(downloadManager.getDownloadStatus(episode.episode_id)?.progress).toBe(0)
        await download.finish()
        await done
    })

    it('marks a broken download as failed, remembers nothing and lets the caller know', async () => {
        const { episode, done } = start()
        const download = await waitForDownload()

        const rejected = expect(done).rejects.toThrow('Network request failed')
        await download.fail(new Error('Network request failed'))

        await rejected
        expect(downloadManager.getDownloadStatus(episode.episode_id)).toEqual(
            expect.objectContaining({ status: 'failed', error: 'Network request failed' }),
        )
        expect(downloadManager.isDownloading(episode.episode_id)).toBe(false)
        expect(await offlineDB.isEpisodeDownloaded(episode.episode_id)).toBe(false)
    })

    it('does not start a second download of the same episode', async () => {
        const episode = freshEpisode()
        const { done } = start(episode)
        const download = await waitForDownload()

        await downloadManager.downloadEpisode(episode, aPodcast())

        expect(downloads).toHaveLength(1)
        await download.finish()
        await done
    })

    it('skips episodes that are already on the device', async () => {
        const { episode, done } = start()
        await (await waitForDownload()).finish()
        await done

        await downloadManager.downloadEpisode(episode, aPodcast())

        expect(downloads).toHaveLength(1)
    })

    it('downloads again when the stored file has vanished', async () => {
        const { episode, done } = start()
        const first = await waitForDownload()
        await first.finish()
        await done
        files.delete(first.path)

        const again = downloadManager.downloadEpisode(episode, aPodcast())
        const second = await (async () => {
            for (let i = 0; i < 10 && downloads.length < 2; i++) await flush()
            return downloads[1]
        })()
        await second.finish()
        await again

        expect(downloads).toHaveLength(2)
        expect(await downloadManager.isDownloaded(episode.episode_id)).toBe(true)
    })
})

describe('choosing the download url', () => {
    it('loads the copy on the PodFetch server, with the api key for basic auth', async () => {
        useStore.setState({ serverUrl: 'https://pod.example/', authType: 'basic', userApiKey: 'key123' })

        start(freshEpisode({ local_url: '/podcasts/folge.mp3' }))

        expect((await waitForDownload()).url).toBe('https://pod.example/podcasts/folge.mp3?apiKey=key123')
    })

    it('never puts the api key into the url for OIDC', async () => {
        useStore.setState({ serverUrl: 'https://pod.example', authType: 'oidc', userApiKey: 'key123' })

        start(freshEpisode({ local_url: '/podcasts/folge.mp3' }))

        expect((await waitForDownload()).url).toBe('https://pod.example/podcasts/folge.mp3')
    })

    it('uses an absolute server copy as it is', async () => {
        useStore.setState({ serverUrl: 'https://pod.example' })

        start(freshEpisode({ local_url: 'https://media.example/folge.mp3' }))

        expect((await waitForDownload()).url).toBe('https://media.example/folge.mp3')
    })

    it('resolves a relative episode url against the server', async () => {
        useStore.setState({ serverUrl: 'https://pod.example' })

        start(freshEpisode({ url: '/proxy/folge.mp3' }))

        expect((await waitForDownload()).url).toBe('https://pod.example/proxy/folge.mp3')
    })

    it('loads from the original feed when the server has no copy', async () => {
        useStore.setState({ serverUrl: 'https://pod.example' })

        start(freshEpisode({ url: 'https://cdn.example/original.mp3' }))

        expect((await waitForDownload()).url).toBe('https://cdn.example/original.mp3')
    })
})

describe('cancelling and deleting', () => {
    it('cancels a running download and removes the partial file', async () => {
        const { episode, done } = start()
        const download = await waitForDownload()
        files.set(download.path, 300)

        await downloadManager.cancelDownload(episode.episode_id)
        await done

        expect(download.paused).toBe(true)
        expect(files.has(download.path)).toBe(false)
        expect(downloadManager.getDownloadStatus(episode.episode_id)?.status).toBe('cancelled')
        expect(downloadManager.isDownloading(episode.episode_id)).toBe(false)
        expect(await offlineDB.isEpisodeDownloaded(episode.episode_id)).toBe(false)
    })

    it('ignores cancelling an episode that is not downloading', async () => {
        await expect(downloadManager.cancelDownload('nothing-running')).resolves.toBeUndefined()
        expect(downloadManager.getDownloadStatus('nothing-running')).toBeUndefined()
    })

    it('deletes file, record and status of a downloaded episode', async () => {
        const { episode, done } = start()
        const download = await waitForDownload()
        await download.finish()
        await done

        await downloadManager.deleteDownload(episode.episode_id)

        expect(files.has(download.path)).toBe(false)
        expect(await downloadManager.isDownloaded(episode.episode_id)).toBe(false)
        expect(downloadManager.getDownloadStatus(episode.episode_id)).toBeUndefined()
    })

    it('forgets a download whose file was removed outside the app', async () => {
        const { episode, done } = start()
        const download = await waitForDownload()
        await download.finish()
        await done
        files.delete(download.path)

        expect(await downloadManager.getLocalPath(episode.episode_id)).toBeNull()
        expect(await offlineDB.isEpisodeDownloaded(episode.episode_id)).toBe(false)
    })

    it('clears running and finished downloads at once', async () => {
        const finished = start()
        await (await waitForDownload()).finish(2000)
        await finished.done
        const running = start()
        const runningDownload = await (async () => {
            for (let i = 0; i < 10 && downloads.length < 2; i++) await flush()
            return downloads[1]
        })()

        await downloadManager.clearAllDownloads()
        await running.done

        expect(runningDownload.paused).toBe(true)
        expect(await downloadManager.getDownloadCount()).toBe(0)
        expect(await downloadManager.getTotalDownloadSize()).toBe(0)
        expect(files.size).toBe(0)
    })
})

describe('progress subscriptions', () => {
    it('hands a new subscriber the current status right away', async () => {
        const { episode, done } = start()
        const download = await waitForDownload()
        download.reportProgress(10, 100)

        const callback = jest.fn()
        downloadManager.subscribeToProgress(episode.episode_id, callback)

        expect(callback).toHaveBeenCalledWith(expect.objectContaining({ status: 'downloading', progress: 0.1 }))
        await download.finish()
        await done
    })

    it('stops calling after unsubscribing', async () => {
        const episode = freshEpisode()
        const callback = jest.fn()
        const unsubscribe = downloadManager.subscribeToProgress(episode.episode_id, callback)
        unsubscribe()

        const { done } = start(episode)
        await (await waitForDownload()).finish()
        await done

        expect(callback).not.toHaveBeenCalled()
    })
})

describe('listing downloads', () => {
    it('lists downloads per podcast', async () => {
        const a = downloadManager.downloadEpisode(freshEpisode({ podcast_id: 'pod-a' }), aPodcast())
        await (await waitForDownload()).finish()
        await a

        expect(await downloadManager.getDownloadsForPodcast('pod-a')).toHaveLength(1)
        expect(await downloadManager.getDownloadsForPodcast('pod-b')).toEqual([])
        expect(await downloadManager.getAllDownloads()).toHaveLength(1)
    })
})
