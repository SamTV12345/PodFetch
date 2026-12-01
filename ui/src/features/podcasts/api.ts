import type { QueryClient } from '@tanstack/react-query'
import { getKey } from '@/lib/queryKeys'
import type { components } from '../../../schema'

export type PodcastDto = components['schemas']['PodcastDto']

/** The lists of podcasts the UI caches (all podcasts, search/filter results). */
const PODCAST_LISTS = [getKey('/api/v1/podcasts'), getKey('/api/v1/podcasts/search')] as const

/** Applies `update` to a podcast wherever it is cached: its detail and every list. */
export const updateCachedPodcast = (
    queryClient: QueryClient,
    podcastId: string,
    update: (podcast: PodcastDto) => PodcastDto,
) => {
    queryClient.setQueriesData<PodcastDto>(
        {
            queryKey: getKey('/api/v1/podcasts/{id}'),
            predicate: (query) =>
                (query.queryKey[2] as { params?: { path?: { id?: string } } } | undefined)?.params?.path?.id ===
                podcastId,
        },
        (podcast) => (podcast ? update(podcast) : podcast),
    )
    for (const queryKey of PODCAST_LISTS) {
        queryClient.setQueriesData<PodcastDto[]>({ queryKey }, (podcasts) =>
            podcasts?.map((podcast) => (podcast.id === podcastId ? update(podcast) : podcast)),
        )
    }
}

/** Drops a deleted podcast from every cached list. */
export const removeCachedPodcast = (queryClient: QueryClient, podcastId: string) => {
    for (const queryKey of PODCAST_LISTS) {
        queryClient.setQueriesData<PodcastDto[]>({ queryKey }, (podcasts) =>
            podcasts?.filter((podcast) => podcast.id !== podcastId),
        )
    }
}

/** Puts a newly added podcast at the top of every cached list. */
export const addCachedPodcast = (queryClient: QueryClient, podcast: PodcastDto) => {
    for (const queryKey of PODCAST_LISTS) {
        queryClient.setQueriesData<PodcastDto[]>({ queryKey }, (podcasts) =>
            podcasts && !podcasts.some((p) => p.id === podcast.id) ? [podcast, ...podcasts] : podcasts,
        )
    }
}
