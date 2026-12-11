import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { $api, client } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'

export type Notification = components['schemas']['NotificationView']

const listKey = $api.queryOptions('get', '/api/v1/notifications', {}).queryKey

/** The newest notifications that aren't cleared, read or not, newest first. */
export const useNotificationList = () =>
    $api.useQuery('get', '/api/v1/notifications', {}, { refetchInterval: 45_000, refetchOnWindowFocus: true })

/**
 * Changes the cached list right away and puts it back if the request fails.
 */
const useOptimistic = <Variables>(
    request: (variables: Variables) => Promise<unknown>,
    change: (variables: Variables) => (list: Notification[]) => Notification[],
) => {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: request,
        onMutate: async (variables) => {
            await queryClient.cancelQueries({ queryKey: listKey })
            const previous = queryClient.getQueryData<Notification[]>(listKey)
            queryClient.setQueryData<Notification[]>(listKey, (current) => current && change(variables)(current))
            return { previous }
        },
        onError: (_error, _variables, context) => {
            queryClient.setQueryData(listKey, context?.previous)
        },
        // Then what the server has, which may hold new ones meanwhile.
        onSettled: () => queryClient.invalidateQueries({ queryKey: listKey }),
    })
}

/** Everything in the list counts as seen; it stays in the list. */
export const useMarkAllRead = () =>
    useOptimistic(
        () => client.PUT('/api/v1/notifications/read-all'),
        () => (list) => list.map((notification) => ({ ...notification, status: 'read' })),
    )

/** Removes notifications from the list. */
export const useDismissNotifications = () =>
    useOptimistic(
        async (ids: string[]) => {
            for (const id of ids) {
                await client.PUT('/api/v1/notifications/dismiss', { body: { id } })
            }
        },
        (ids) => (list) => list.filter((notification) => !ids.includes(notification.id)),
    )

/** One request for all of them: one per notification fails (and rolls back) with thousands of them. */
export const useDismissAllNotifications = () =>
    useOptimistic(
        () => client.PUT('/api/v1/notifications/dismiss-all'),
        () => () => [],
    )

/** Downloads the episodes of failed-download notifications again and clears those notifications. */
export const useRetryDownloads = () => {
    const { t } = useTranslation()
    const dismiss = useDismissNotifications()

    return useMutation({
        mutationFn: async (notifications: Notification[]) => {
            for (const notification of notifications) {
                if (notification.episode) {
                    // This endpoint takes the feed's id of the episode.
                    await client.PUT('/api/v1/podcasts/{id}/episodes/download', {
                        params: { path: { id: notification.episode.episode_id } },
                    })
                }
            }
            return notifications
        },
        onSuccess: (notifications) => {
            enqueueSnackbar(t('notification-retry-started', { count: notifications.length }), { variant: 'success' })
            dismiss.mutate(notifications.map((notification) => notification.id))
        },
    })
}
