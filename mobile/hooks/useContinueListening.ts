import { $api } from '@/client'
import type { components } from '@/schema'
import { isInProgress } from '@/utils/progress'

const PAGE_SIZE = 20

const started = (item: components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']) =>
    isInProgress(item.episode, item.podcastEpisode.total_time)

/** The episodes the user started but did not finish, last played first, loaded page by page. */
export const useContinueListening = (enabled: boolean) =>
    $api.useInfiniteQuery(
        'get',
        '/api/v1/podcasts/episode/lastwatched',
        { params: { query: { inProgress: true, limit: PAGE_SIZE } } },
        {
            enabled,
            pageParamName: 'lastTimestamp',
            // Not undefined: openapi-react-query would send 0 for it, which is no timestamp.
            initialPageParam: null,
            // A server older than this app answers with everything ever played, on every page.
            getNextPageParam: (lastPage) =>
                lastPage.length < PAGE_SIZE || !lastPage.every(started)
                    ? undefined
                    : lastPage.at(-1)?.episode.timestamp,
            select: (data) => data.pages.flat().filter(started),
        },
    )
