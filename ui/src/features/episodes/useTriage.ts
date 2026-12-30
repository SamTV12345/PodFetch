import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { client } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import { type EpisodeWithHistory, removeFromTriageList } from './api'

type TriageStatus = 'queued' | 'dismissed' | 'archived'

const DONE_MESSAGE: Record<TriageStatus, string> = {
    queued: 'episode-queued',
    dismissed: 'episode-dismissed',
    archived: 'episode-archived',
}

const WAITING_LIST_KEY = getKey('/api/v1/episodes/waiting-list')
const INBOX_COUNT_KEY = getKey('/api/v1/episodes/inbox/count')

/**
 * Moves an episode out of the inbox or the waiting list: queued (to the
 * waiting list), archived or dismissed. It leaves the list it was in right
 * away; the list it goes to loads fresh.
 */
export const useTriage = (from: 'inbox' | 'waiting-list') => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ item, status }: { item: EpisodeWithHistory; status: TriageStatus }) =>
            client.PUT('/api/v1/episodes/{id}/triage', {
                params: { path: { id: item.podcastEpisode.id } },
                body: { status },
            }),
        onSuccess: (_data, { item, status }) => {
            const episodeId = item.podcastEpisode.id
            if (from === 'inbox') {
                removeFromTriageList(queryClient, '/api/v1/episodes/inbox', episodeId)
                void queryClient.invalidateQueries({ queryKey: INBOX_COUNT_KEY })
            } else {
                queryClient.setQueryData<EpisodeWithHistory[]>(WAITING_LIST_KEY, (list) =>
                    list?.filter((queued) => queued.podcastEpisode.id !== episodeId),
                )
            }
            if (status === 'queued') {
                void queryClient.invalidateQueries({ queryKey: WAITING_LIST_KEY })
            }
            if (status === 'archived') {
                void queryClient.invalidateQueries({ queryKey: getKey('/api/v1/episodes/archive') })
            }
            enqueueSnackbar(t(DONE_MESSAGE[status]), { variant: 'success' })
        },
    })
}

export const useClearInbox = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: () => client.POST('/api/v1/episodes/inbox/clear'),
        onSuccess: () => {
            removeFromTriageList(queryClient, '/api/v1/episodes/inbox', 'all')
            void queryClient.invalidateQueries({ queryKey: INBOX_COUNT_KEY })
            enqueueSnackbar(t('inbox-cleared'), { variant: 'success' })
        },
    })
}

/** Puts the waiting list in a new order; the page shows it before the server has stored it. */
export const useArrangeWaitingList = () => {
    const queryClient = useQueryClient()

    return useMutation({
        // One after the other, so the order chosen last is the one that stays.
        scope: { id: 'waiting-list-order' },
        mutationFn: (items: EpisodeWithHistory[]) =>
            client.PUT('/api/v1/episodes/waiting-list', {
                body: { episodeIds: items.map((item) => item.podcastEpisode.id) },
            }),
        onMutate: async (items) => {
            await queryClient.cancelQueries({ queryKey: WAITING_LIST_KEY })
            queryClient.setQueryData<EpisodeWithHistory[]>(WAITING_LIST_KEY, items)
        },
        onError: () => queryClient.invalidateQueries({ queryKey: WAITING_LIST_KEY }),
    })
}

export const useClearWaitingList = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: () => client.POST('/api/v1/episodes/waiting-list/clear'),
        onSuccess: () => {
            queryClient.setQueryData<EpisodeWithHistory[]>(WAITING_LIST_KEY, [])
            enqueueSnackbar(t('waiting-list-cleared'), { variant: 'success' })
        },
    })
}
