import { type InfiniteData, type QueryClient, useInfiniteQuery } from '@tanstack/react-query'
import { queuedEpisodeKey } from '@/features/player/queue'
import { client } from '@/lib/http'
import { getKey, INFINITE } from '@/lib/queryKeys'
import type { components } from '../../../schema'

export type EpisodeWithHistory = components['schemas']['PodcastEpisodeWithHistory']
export type EpisodeDto = components['schemas']['PodcastEpisodeDto']

/** Episode lists are cached either as one page or, paginated, as pages. */
type EpisodeListCache = EpisodeWithHistory[] | InfiniteData<EpisodeWithHistory[], string | undefined>

const EPISODES_PATH = '/api/v1/podcasts/{id}/episodes'

/** Which of a podcast's episodes to list. */
export type EpisodeFilter = 'all' | 'unplayed' | 'downloaded'

const filterQuery = (filter: EpisodeFilter) => ({
    only_unlistened: filter === 'unplayed',
    only_downloaded: filter === 'downloaded',
})

export const podcastEpisodesKey = (podcastId: string, filter: EpisodeFilter) =>
    [...getKey(EPISODES_PATH), { params: { path: { id: podcastId }, query: filterQuery(filter) } }, INFINITE] as const

/**
 * The episodes of a podcast, newest first, loaded page by page. The API pages
 * by the recording date of the last episode it returned.
 */
export const usePodcastEpisodes = (podcastId: string, filter: EpisodeFilter) =>
    useInfiniteQuery({
        queryKey: podcastEpisodesKey(podcastId, filter),
        queryFn: async ({ pageParam, signal }) => {
            const { data, error } = await client.GET(EPISODES_PATH, {
                signal,
                params: {
                    path: { id: podcastId },
                    query: {
                        ...filterQuery(filter),
                        ...(pageParam ? { last_podcast_episode: pageParam } : {}),
                    },
                },
            })
            if (error) {
                throw error
            }
            return data ?? []
        },
        initialPageParam: undefined as string | undefined,
        // Episodes without a date come last, and an empty cursor would load the first page again.
        getNextPageParam: (lastPage) => lastPage.at(-1)?.podcastEpisode.date_of_recording || undefined,
        enabled: podcastId.length > 0,
    })

const TRIAGE_PAGE_SIZE = 30

/** Episode lists of the whole library, paged by the date of the last episode. */
export type TriageListPath = '/api/v1/episodes/inbox' | '/api/v1/episodes/archive'

export const triageListKey = (path: TriageListPath) => [...getKey(path), INFINITE] as const

/** The inbox or the archive, loaded page by page. */
export const useTriageList = (path: TriageListPath) =>
    useInfiniteQuery({
        queryKey: triageListKey(path),
        queryFn: async ({ pageParam, signal }) => {
            const { data, error } = await client.GET(path, {
                signal,
                params: { query: { lastEpisodeDate: pageParam, limit: TRIAGE_PAGE_SIZE } },
            })
            if (error) {
                throw error
            }
            return data ?? []
        },
        initialPageParam: undefined as string | undefined,
        getNextPageParam: (lastPage) =>
            lastPage.length < TRIAGE_PAGE_SIZE
                ? undefined
                : lastPage.at(-1)?.podcastEpisode.date_of_recording || undefined,
    })

const LAST_WATCHED_PATH = '/api/v1/podcasts/episode/lastwatched'
const CONTINUE_PAGE_SIZE = 12

/** The episodes the user started but did not finish, last played first, loaded page by page. */
export const useContinueListening = () =>
    useInfiniteQuery({
        queryKey: [...getKey(LAST_WATCHED_PATH), INFINITE] as const,
        queryFn: async ({ pageParam, signal }) => {
            const { data, error } = await client.GET(LAST_WATCHED_PATH, {
                signal,
                params: { query: { inProgress: true, limit: CONTINUE_PAGE_SIZE, lastTimestamp: pageParam } },
            })
            if (error) {
                throw error
            }
            return data ?? []
        },
        initialPageParam: undefined as string | undefined,
        getNextPageParam: (lastPage) =>
            lastPage.length < CONTINUE_PAGE_SIZE ? undefined : lastPage.at(-1)?.episode.timestamp,
    })

/** Drops episodes from the inbox or the archive (`all` empties it). */
export const removeFromTriageList = (queryClient: QueryClient, path: TriageListPath, episodeId: string | 'all') => {
    queryClient.setQueryData<InfiniteData<EpisodeWithHistory[], string | undefined>>(
        triageListKey(path),
        (data) =>
            data && {
                ...data,
                pages: data.pages.map((page) =>
                    episodeId === 'all' ? [] : page.filter((item) => item.podcastEpisode.id !== episodeId),
                ),
            },
    )
}

const mapEpisodeList = (
    data: EpisodeListCache | undefined,
    map: (episode: EpisodeWithHistory) => EpisodeWithHistory,
): EpisodeListCache | undefined => {
    if (!data) {
        return data
    }
    if (Array.isArray(data)) {
        return data.map(map)
    }
    return { ...data, pages: data.pages.map((page) => page.map(map)) }
}

/**
 * Applies `update` to one episode (by `episode_id`) in every cached episode
 * list, whichever podcast, filter or page it is on.
 */
export const updateCachedEpisode = (
    queryClient: QueryClient,
    episodeId: string,
    update: (episode: EpisodeWithHistory) => EpisodeWithHistory,
) => {
    queryClient.setQueriesData<EpisodeListCache>({ queryKey: getKey(EPISODES_PATH) }, (data) =>
        mapEpisodeList(data, (episode) =>
            episode.podcastEpisode.episode_id === episodeId ? update(episode) : episode,
        ),
    )
}

/**
 * Applies a change the server made (or will make) to an episode everywhere
 * the UI holds it: every cached list and the player queue.
 */
export const updateEpisode = (
    queryClient: QueryClient,
    episodeId: string,
    update: (episode: EpisodeWithHistory) => EpisodeWithHistory,
) => {
    updateCachedEpisode(queryClient, episodeId, update)
    queryClient.setQueryData<EpisodeWithHistory>(queuedEpisodeKey(episodeId), (queued) =>
        queued ? update(queued) : queued,
    )
}

/** Merges fields of the episode itself (download status, urls, favored, …). */
export const patchEpisode =
    (patch: Partial<EpisodeDto>) =>
    (episode: EpisodeWithHistory): EpisodeWithHistory => ({
        ...episode,
        podcastEpisode: { ...episode.podcastEpisode, ...patch },
    })

/** The episode with its listening position at `position` seconds. */
export const withPosition = (episode: EpisodeWithHistory, position: number): EpisodeWithHistory => ({
    ...episode,
    podcastHistoryItem: episode.podcastHistoryItem
        ? { ...episode.podcastHistoryItem, position }
        : episode.podcastHistoryItem,
})

/** The episode as listened to the end, as the server records it. */
export const withPlayedHistory = (episode: EpisodeWithHistory, totalTime: number): EpisodeWithHistory => {
    const now = new Date().toISOString()
    return {
        ...episode,
        podcastHistoryItem: {
            ...(episode.podcastHistoryItem ?? {
                device: 'webview',
                episode: episode.podcastEpisode.episode_id,
                guid: episode.podcastEpisode.guid,
                podcast: episode.podcastEpisode.podcast_id,
                started: 0,
            }),
            action: 'play',
            position: totalTime,
            total: totalTime,
            timestamp: now,
        },
    }
}

/**
 * A download request only queues the download. Polls the podcast's episodes
 * until this one is on the server (or gives up), then updates the caches
 * and the queue.
 * Resolves to whether the download finished.
 */
export const waitForDownload = async (
    queryClient: QueryClient,
    podcastId: string,
    episodeId: string,
    { attempts = 20, intervalMs = 1500 } = {},
): Promise<boolean> => {
    for (let i = 0; i < attempts; i++) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs))
        const { data } = await client.GET(EPISODES_PATH, {
            params: { path: { id: podcastId }, query: { only_unlistened: false } },
        })
        const downloaded = data?.find((item) => item.podcastEpisode.episode_id === episodeId)?.podcastEpisode
        if (downloaded?.status) {
            updateEpisode(queryClient, episodeId, patchEpisode(downloaded))
            return true
        }
    }
    return false
}

/** Lists of episodes across the library that change when episodes arrive, download or go. */
const LIBRARY_EPISODE_LISTS = [
    '/api/v1/podcasts/timeline',
    '/api/v1/episodes/inbox',
    '/api/v1/episodes/inbox/count',
    '/api/v1/episodes/archive',
    '/api/v1/episodes/waiting-list',
    LAST_WATCHED_PATH,
    EPISODES_PATH,
] as const

/**
 * Refetches the episode lists that are on screen and marks the rest stale,
 * e.g. when the server announces new or downloaded episodes.
 */
export const refreshEpisodeLists = (queryClient: QueryClient) =>
    Promise.all(LIBRARY_EPISODE_LISTS.map((path) => queryClient.invalidateQueries({ queryKey: getKey(path) })))
