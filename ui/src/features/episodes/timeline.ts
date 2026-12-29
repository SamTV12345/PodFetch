import { useInfiniteQuery } from '@tanstack/react-query'
import { client } from '@/lib/http'
import { getKey, INFINITE } from '@/lib/queryKeys'

const TIMELINE_PATH = '/api/v1/podcasts/timeline'

export type TimelineFilter = {
    favoredOnly: boolean
    notListened: boolean
    favoredEpisodes: boolean
}

/** The timeline of new episodes, loaded page by page (by recording date). */
export const useTimeline = (filter: TimelineFilter, { enabled = true } = {}) =>
    useInfiniteQuery({
        queryKey: [...getKey(TIMELINE_PATH), { params: { query: filter } }, INFINITE] as const,
        queryFn: async ({ pageParam, signal }) => {
            const { data, error } = await client.GET(TIMELINE_PATH, {
                signal,
                params: { query: { ...filter, ...(pageParam ? { lastTimestamp: pageParam } : {}) } },
            })
            if (error) {
                throw error
            }
            return data ?? { data: [], totalElements: 0 }
        },
        initialPageParam: undefined as string | undefined,
        getNextPageParam: (lastPage, pages) => {
            const loaded = pages.reduce((count, page) => count + page.data.length, 0)
            if (lastPage.data.length === 0 || loaded >= lastPage.totalElements) {
                return undefined
            }
            // Episodes without a date come last, and an empty cursor would load the first page again.
            return lastPage.data.at(-1)?.podcast_episode.date_of_recording || undefined
        },
        enabled,
    })
