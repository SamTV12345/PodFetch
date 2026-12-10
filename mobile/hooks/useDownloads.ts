import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import type { components } from '@/schema'
import { downloadManager } from '@/store/downloadManager'
import { offlineDB } from '@/store/offlineStore'
import { offlineKeys } from './offlineKeys'

type Episode = components['schemas']['PodcastEpisodeDto']
type Podcast = components['schemas']['PodcastDto']

const FINISHED = new Set(['completed', 'failed', 'cancelled'])

/** The live status of one download, straight from the download manager. */
export function useDownloadProgress(episodeId: string) {
    return useSyncExternalStore(
        (onChange) => downloadManager.subscribe((changed) => changed === episodeId && onChange()),
        () => downloadManager.getDownloadStatus(episodeId),
    )
}

/**
 * Keeps the cached download lists in step with the download manager: when a
 * download finishes, fails, is cancelled or deleted - from any screen - the
 * lists and the episode's state are read again.
 */
function useInvalidateOnDownloadChange() {
    const queryClient = useQueryClient()
    useEffect(
        () =>
            downloadManager.subscribe((episodeId) => {
                const status = downloadManager.getDownloadStatus(episodeId)?.status
                if (status === undefined || FINISHED.has(status)) {
                    queryClient.invalidateQueries({ queryKey: offlineKeys.downloads() })
                }
            }),
        [queryClient],
    )
}

/** Download state of one episode and what can be done with it. */
export function useEpisodeDownload(episodeId: string) {
    const queryClient = useQueryClient()
    useInvalidateOnDownloadChange()
    const progress = useDownloadProgress(episodeId) ?? null

    // getLocalPath also forgets downloads whose file was removed outside the app.
    const localPathQuery = useQuery({
        queryKey: offlineKeys.download(episodeId),
        queryFn: () => downloadManager.getLocalPath(episodeId),
    })

    const invalidate = () => queryClient.invalidateQueries({ queryKey: offlineKeys.downloads() })

    const start = useMutation({
        mutationFn: ({ episode, podcast }: { episode: Episode; podcast: Podcast }) =>
            downloadManager.downloadEpisode(episode, podcast),
        onSettled: invalidate,
    })
    const cancel = useMutation({ mutationFn: () => downloadManager.cancelDownload(episodeId), onSettled: invalidate })
    const remove = useMutation({ mutationFn: () => downloadManager.deleteDownload(episodeId), onSettled: invalidate })

    const status = progress?.status
    const localPath = localPathQuery.data ?? null

    return {
        isDownloaded: localPath !== null,
        isDownloading: status === 'pending' || status === 'downloading',
        // Only a running download has progress worth showing.
        progress: status && !FINISHED.has(status) ? progress : null,
        localPath,
        isLoading: localPathQuery.isPending,
        startDownload: (episode: Episode, podcast: Podcast) => start.mutateAsync({ episode, podcast }),
        cancelDownload: () => cancel.mutateAsync(),
        deleteDownload: () => remove.mutateAsync(),
        refresh: async () => {
            await localPathQuery.refetch()
        },
    }
}

/** All downloaded episodes, newest first, with their total size. */
export function useDownloadedEpisodes() {
    const queryClient = useQueryClient()
    useInvalidateOnDownloadChange()

    const query = useQuery({
        queryKey: offlineKeys.downloadList(),
        queryFn: async () => {
            const [episodes, totalSize] = await Promise.all([
                downloadManager.getAllDownloads(),
                downloadManager.getTotalDownloadSize(),
            ])
            return { episodes, totalSize }
        },
    })

    const invalidate = () => queryClient.invalidateQueries({ queryKey: offlineKeys.downloads() })
    const remove = useMutation({
        mutationFn: (episodeId: string) => downloadManager.deleteDownload(episodeId),
        onSettled: invalidate,
    })
    const clear = useMutation({ mutationFn: () => downloadManager.clearAllDownloads(), onSettled: invalidate })

    return {
        episodes: query.data?.episodes ?? [],
        totalSize: query.data?.totalSize ?? 0,
        isLoading: query.isPending,
        refresh: async () => {
            await query.refetch()
        },
        deleteEpisode: (episodeId: string) => remove.mutateAsync(episodeId),
        clearAll: () => clear.mutateAsync(),
    }
}

/** The stored download of one episode (name, file, size...), or null. */
export function useDownloadedEpisode(episodeId: string | undefined) {
    useInvalidateOnDownloadChange()
    return useQuery({
        queryKey: [...offlineKeys.download(episodeId ?? ''), 'details'],
        queryFn: () => offlineDB.getDownloadedEpisode(episodeId ?? ''),
        enabled: Boolean(episodeId),
    })
}

/** Downloaded episodes of one podcast. */
export function usePodcastDownloads(podcastId: string) {
    useInvalidateOnDownloadChange()
    const query = useQuery({
        queryKey: offlineKeys.podcastDownloads(podcastId),
        queryFn: () => downloadManager.getDownloadsForPodcast(podcastId),
    })

    return {
        episodes: query.data ?? [],
        isLoading: query.isPending,
        refresh: async () => {
            await query.refetch()
        },
    }
}

/** Bytes in a human readable size. */
export function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`
}
