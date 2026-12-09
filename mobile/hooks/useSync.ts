import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import type { components } from '@/schema'
import type { LocalWatchProgress } from '@/store/offlineStore'
import { syncService } from '@/store/syncService'
import { offlineKeys } from './offlineKeys'

type Episode = components['schemas']['PodcastEpisodeDto']

/** Progress is written at most this often while an episode plays. */
const SAVE_INTERVAL_MS = 5000

/** Watch progress of an episode, stored on the device and synced when online. */
export function useWatchProgress(episodeId: string | undefined) {
    const queryClient = useQueryClient()
    const lastSave = useRef(0)

    const query = useQuery({
        queryKey: offlineKeys.progress(episodeId ?? ''),
        queryFn: () => syncService.getLocalProgress(episodeId ?? ''),
        enabled: episodeId !== undefined,
    })

    const save = useMutation({
        mutationFn: ({
            episode,
            watchedTimeMs,
            totalTimeMs,
        }: {
            episode: Episode
            watchedTimeMs: number
            totalTimeMs: number
        }) => syncService.saveWatchProgress(episode, watchedTimeMs, totalTimeMs),
        onSuccess: (_, { episode, watchedTimeMs, totalTimeMs }) => {
            queryClient.setQueryData<LocalWatchProgress>(offlineKeys.progress(episode.episode_id), {
                episodeId: episode.episode_id,
                podcastId: episode.podcast_id,
                watchedTime: watchedTimeMs,
                totalTime: totalTimeMs,
                updatedAt: new Date().toISOString(),
                syncedAt: null,
                needsSync: true,
            })
            queryClient.invalidateQueries({ queryKey: offlineKeys.pendingSync() })
        },
    })

    const pull = useMutation({
        mutationFn: (id: string) => syncService.pullProgressFromServer(id),
        onSuccess: (progress, id) => queryClient.setQueryData(offlineKeys.progress(id), progress),
    })

    const progress = query.data ?? null

    return {
        progress,
        isLoading: (episodeId !== undefined && query.isPending) || pull.isPending,
        isSyncing: save.isPending,
        /** Saves locally and syncs when possible; calls within five seconds of the last save are skipped. */
        saveProgress: async (episode: Episode, watchedTimeMs: number, totalTimeMs: number) => {
            const now = Date.now()
            if (now - lastSave.current < SAVE_INTERVAL_MS) return
            lastSave.current = now
            await save.mutateAsync({ episode, watchedTimeMs, totalTimeMs })
        },
        /** Takes the server's position when online, the device's otherwise. */
        pullProgress: async () => (episodeId ? pull.mutateAsync(episodeId) : null),
        watchedTimeMs: progress?.watchedTime ?? 0,
        totalTimeMs: progress?.totalTime ?? 0,
        progressPercent: progress && progress.totalTime > 0 ? (progress.watchedTime / progress.totalTime) * 100 : 0,
    }
}

/** How much progress waits for the server, and a way to send it now. */
export function useSync() {
    const queryClient = useQueryClient()

    const pending = useQuery({
        queryKey: offlineKeys.pendingSync(),
        queryFn: () => syncService.getPendingSyncCount(),
    })

    const sync = useMutation({
        mutationFn: () => syncService.syncAllProgress(),
        onSettled: () => queryClient.invalidateQueries({ queryKey: offlineKeys.all }),
    })

    return {
        isSyncing: sync.isPending,
        pendingCount: pending.data ?? 0,
        lastResult: sync.data ?? null,
        syncAll: () => sync.mutateAsync(),
        refresh: async () => {
            await pending.refetch()
        },
    }
}

/** Starts the periodic sync while mounted; belongs in the root layout. */
export function useAutoSync(intervalMs: number = 30000) {
    useEffect(() => {
        syncService.startAutoSync(intervalMs)
        return () => syncService.stopAutoSync()
    }, [intervalMs])
}
