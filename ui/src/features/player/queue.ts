import { type QueryClient, skipToken, useQuery } from '@tanstack/react-query'
import type { components } from '../../../schema'
import useAudioPlayer from './AudioPlayerSlice'

export type QueuedEpisode = components['schemas']['PodcastEpisodeWithHistory']

/**
 * The queue's episodes live in the query cache, the player store keeps
 * only their ids. A change to an episode (downloaded, new position, ...)
 * goes through updateEpisode and reaches the player like every other list.
 */
export const queuedEpisodeKey = (episodeId: string) => ['player', 'episode', episodeId] as const

export const QUEUE_KEY_PREFIX = ['player', 'episode'] as const

/** Puts the episodes in the cache for good: nothing refetches them, they are only ever updated. */
export const cacheQueue = (queryClient: QueryClient, episodes: QueuedEpisode[]) => {
    queryClient.setQueryDefaults(QUEUE_KEY_PREFIX, {
        gcTime: Number.POSITIVE_INFINITY,
        staleTime: Number.POSITIVE_INFINITY,
    })
    for (const episode of episodes) {
        queryClient.setQueryData<QueuedEpisode>(queuedEpisodeKey(episode.podcastEpisode.episode_id), (cached) => ({
            ...episode,
            // Callers that only have the episode (chapters, search hits) keep the known position.
            podcastHistoryItem: episode.podcastHistoryItem ?? cached?.podcastHistoryItem ?? null,
        }))
    }
}

export const getQueuedEpisode = (queryClient: QueryClient, episodeId: string | undefined) =>
    episodeId ? queryClient.getQueryData<QueuedEpisode>(queuedEpisodeKey(episodeId)) : undefined

export const useQueuedEpisode = (episodeId: string | undefined) =>
    useQuery<QueuedEpisode>({
        queryKey: queuedEpisodeKey(episodeId ?? ''),
        // Only ever filled by cacheQueue and updateEpisode.
        queryFn: skipToken,
    }).data

export const useCurrentEpisodeId = () =>
    useAudioPlayer((state) => (state.currentIndex === undefined ? undefined : state.queue[state.currentIndex]))

/** The episode that is playing (or paused), as the cache has it now. */
export const useCurrentEpisode = () => useQueuedEpisode(useCurrentEpisodeId())
