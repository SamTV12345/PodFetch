import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Alert } from 'react-native'
import { $api } from '@/client'
import { useStore } from '@/store/store'
import type { QueuedEpisode } from '@/utils/waitingList'

export type TriageStatus = 'queued' | 'dismissed' | 'archived'

const PAGE_SIZE = 30

const TRIAGE_PATHS = [
    '/api/v1/episodes/inbox',
    '/api/v1/episodes/inbox/count',
    '/api/v1/episodes/waiting-list',
] as const

/** The new episodes nobody decided about yet, loaded page by page. */
export const useInbox = (enabled: boolean) =>
    $api.useInfiniteQuery(
        'get',
        '/api/v1/episodes/inbox',
        { params: { query: { limit: PAGE_SIZE } } },
        {
            enabled,
            pageParamName: 'lastEpisodeDate',
            // Not undefined: openapi-react-query would send 0 for it, a date before every episode.
            initialPageParam: null,
            // The API pages by the date of the last episode it returned.
            getNextPageParam: (lastPage) =>
                lastPage.length < PAGE_SIZE ? undefined : lastPage.at(-1)?.podcastEpisode.date_of_recording,
        },
    )

const WAITING_LIST_KEY = ['get', '/api/v1/episodes/waiting-list']

/** The waiting list, and putting it in order or emptying it. */
export const useWaitingList = (enabled: boolean) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const query = $api.useQuery('get', '/api/v1/episodes/waiting-list', {}, { enabled })
    const reload = () => queryClient.invalidateQueries({ queryKey: WAITING_LIST_KEY })
    const onError = () => {
        Alert.alert(t('triage-failed'))
        return reload()
    }
    const arrange = $api.useMutation('put', '/api/v1/episodes/waiting-list', {
        // One after the other, so the order chosen last is the one that stays.
        scope: { id: 'waiting-list-order' },
        onError,
    })
    const clear = $api.useMutation('post', '/api/v1/episodes/waiting-list/clear', { onSuccess: reload, onError })

    return {
        query,
        /** Shows the new order right away and stores it. */
        arrange: async (items: QueuedEpisode[]) => {
            await queryClient.cancelQueries({ queryKey: WAITING_LIST_KEY })
            queryClient.setQueriesData({ queryKey: WAITING_LIST_KEY }, items)
            arrange.mutate({ body: { episodeIds: items.map((item) => item.podcastEpisode.id) } })
        },
        clear: () => clear.mutate({}),
    }
}

/** How many episodes are in the inbox. */
export const useInboxCount = () => {
    const enabled = useStore((state) => Boolean(state.serverUrl) && !state.offlineMode)
    return (
        $api.useQuery('get', '/api/v1/episodes/inbox/count', {}, { enabled, refetchInterval: 5 * 60_000 }).data
            ?.count ?? 0
    )
}

/** Deciding about an episode, or about the whole inbox at once. */
export const useTriage = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const options = {
        // Waiting for the reload keeps the row disabled until it is gone.
        onSuccess: () =>
            Promise.all(TRIAGE_PATHS.map((path) => queryClient.invalidateQueries({ queryKey: ['get', path] }))),
        onError: () => Alert.alert(t('triage-failed')),
    }
    const decide = $api.useMutation('put', '/api/v1/episodes/{id}/triage', options)
    const clear = $api.useMutation('post', '/api/v1/episodes/inbox/clear', options)

    return {
        decide: (id: string, status: TriageStatus) => decide.mutate({ params: { path: { id } }, body: { status } }),
        clearInbox: () => clear.mutate({}),
        isPending: decide.isPending || clear.isPending,
    }
}
