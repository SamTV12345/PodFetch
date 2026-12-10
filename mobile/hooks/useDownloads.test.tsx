import { act, renderHook, waitFor } from '@testing-library/react-native'
import { downloadManager } from '@/store/downloadManager'
import { useStore } from '@/store/store'
import { downloads, files, flush } from '@/test/fileSystem'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { queryWrapper } from '@/test/render'
import { formatBytes, useDownloadedEpisodes, useEpisodeDownload, usePodcastDownloads } from './useDownloads'

// The hooks drive the real download manager; the file system decides when a download finishes.

let nextId = 0
const freshEpisode = (overrides: Parameters<typeof anEpisode>[0] = {}) =>
    anEpisode({ episode_id: `hook-episode-${++nextId}`, ...overrides })

const nextDownload = async (count: number) => {
    for (let i = 0; i < 20 && downloads.length < count; i++) await flush()
    return downloads[count - 1]
}

const downloadCompletely = async (episode = freshEpisode(), bytes = 1000) => {
    const done = downloadManager.downloadEpisode(episode, aPodcast())
    await (await nextDownload(downloads.length + 1)).finish(bytes)
    await done
    return episode
}

beforeEach(() => {
    useStore.setState({ serverUrl: null, authType: 'none' })
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

describe('useEpisodeDownload', () => {
    it('knows an episode that is already on the device', async () => {
        const episode = await downloadCompletely()

        const { result } = await renderHook(() => useEpisodeDownload(episode.episode_id), { wrapper: queryWrapper() })

        await waitFor(() => expect(result.current.isLoading).toBe(false))
        expect(result.current).toMatchObject({ isDownloaded: true, isDownloading: false })
        expect(result.current.localPath).toMatch(/^file:\/\/\/documents\/episodes\//)
    })

    it('follows a download from start to finish', async () => {
        const episode = freshEpisode()
        const { result } = await renderHook(() => useEpisodeDownload(episode.episode_id), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.isLoading).toBe(false))
        expect(result.current.isDownloaded).toBe(false)

        let done: Promise<void> = Promise.resolve()
        await act(async () => {
            done = result.current.startDownload(episode, aPodcast())
        })
        const download = await nextDownload(1)
        await act(async () => download.reportProgress(400, 1000))

        expect(result.current.isDownloading).toBe(true)
        expect(result.current.progress?.progress).toBe(0.4)

        await act(async () => {
            await download.finish()
            await done
        })

        await waitFor(() => expect(result.current.localPath).toBe(download.path))
        expect(result.current).toMatchObject({ isDownloaded: true, isDownloading: false })
    })

    it('stops showing a download when it fails and passes the error on', async () => {
        const episode = freshEpisode()
        const { result } = await renderHook(() => useEpisodeDownload(episode.episode_id), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.isLoading).toBe(false))

        let failed: Promise<unknown> = Promise.resolve()
        await act(async () => {
            failed = result.current.startDownload(episode, aPodcast()).catch((error: Error) => error.message)
        })
        await act(async () => {
            await (await nextDownload(1)).fail(new Error('Speicher voll'))
        })

        expect(await failed).toBe('Speicher voll')
        expect(result.current).toMatchObject({ isDownloading: false, isDownloaded: false, localPath: null })
    })

    it('cancels a running download', async () => {
        const episode = freshEpisode()
        const { result } = await renderHook(() => useEpisodeDownload(episode.episode_id), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.isLoading).toBe(false))
        let done: Promise<void> = Promise.resolve()
        await act(async () => {
            done = result.current.startDownload(episode, aPodcast())
        })
        await nextDownload(1)

        await act(async () => {
            await result.current.cancelDownload()
            await done
        })

        expect(result.current).toMatchObject({ isDownloading: false, isDownloaded: false, progress: null })
    })

    it('deletes a downloaded episode', async () => {
        const episode = await downloadCompletely()
        const { result } = await renderHook(() => useEpisodeDownload(episode.episode_id), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.isDownloaded).toBe(true))

        await act(() => result.current.deleteDownload())

        await waitFor(() => expect(result.current).toMatchObject({ isDownloaded: false, localPath: null }))
        expect(files.size).toBe(0)
    })

    it('notices on refresh that the file is gone', async () => {
        const episode = await downloadCompletely()
        const { result } = await renderHook(() => useEpisodeDownload(episode.episode_id), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.isDownloaded).toBe(true))
        files.clear()

        await act(() => result.current.refresh())

        await waitFor(() => expect(result.current).toMatchObject({ isDownloaded: false, localPath: null }))
    })
})

describe('useDownloadedEpisodes', () => {
    it('lists all downloads with their total size', async () => {
        await downloadCompletely(freshEpisode(), 1024)
        await downloadCompletely(freshEpisode(), 2048)

        const { result } = await renderHook(() => useDownloadedEpisodes(), { wrapper: queryWrapper() })

        await waitFor(() => expect(result.current.isLoading).toBe(false))
        expect(result.current.episodes).toHaveLength(2)
        expect(result.current.totalSize).toBe(3072)
    })

    it('deletes one download and refreshes the list', async () => {
        const keep = await downloadCompletely()
        const remove = await downloadCompletely()
        const { result } = await renderHook(() => useDownloadedEpisodes(), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.episodes).toHaveLength(2))

        await act(() => result.current.deleteEpisode(remove.episode_id))

        await waitFor(() => expect(result.current.episodes.map((e) => e.episodeId)).toEqual([keep.episode_id]))
    })

    it('clears everything', async () => {
        await downloadCompletely()
        await downloadCompletely()
        const { result } = await renderHook(() => useDownloadedEpisodes(), { wrapper: queryWrapper() })
        await waitFor(() => expect(result.current.episodes).toHaveLength(2))

        await act(() => result.current.clearAll())

        await waitFor(() => expect(result.current).toMatchObject({ episodes: [], totalSize: 0 }))
    })
})

it('usePodcastDownloads only lists episodes of that podcast', async () => {
    await downloadCompletely(freshEpisode({ podcast_id: 'mine' }))
    await downloadCompletely(freshEpisode({ podcast_id: 'other' }))

    const { result } = await renderHook(() => usePodcastDownloads('mine'), { wrapper: queryWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.episodes.map((e) => e.podcastId)).toEqual(['mine'])
})

it.each([
    [0, '0 B'],
    [512, '512 B'],
    [1024, '1 KB'],
    [1536, '1.5 KB'],
    [5 * 1024 * 1024, '5 MB'],
    [1.25 * 1024 ** 3, '1.25 GB'],
])('formatBytes(%p) is %p', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text)
})
