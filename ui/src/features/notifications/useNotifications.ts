import { useMutation, useQueryClient } from '@tanstack/react-query'
import { $api, client } from '@/lib/http'
import type { components } from '../../../schema'

export type Notification = components['schemas']['Notification']

const unreadKey = $api.queryOptions('get', '/api/v1/notifications/unread', {}).queryKey

const newestFirst = (notifications: Notification[]) =>
    [...notifications].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))

export const useUnreadNotifications = () =>
    $api.useQuery(
        'get',
        '/api/v1/notifications/unread',
        {},
        { refetchInterval: 45_000, refetchOnWindowFocus: true, select: newestFirst },
    )

/**
 * Removes notifications from the cache right away and puts them back if the
 * request fails.
 */
const useOptimisticDismiss = <Variables>(
    request: (variables: Variables) => Promise<unknown>,
    keep: (variables: Variables) => (notification: Notification) => boolean,
) => {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: request,
        onMutate: async (variables) => {
            await queryClient.cancelQueries({ queryKey: unreadKey })
            const previous = queryClient.getQueryData<Notification[]>(unreadKey)
            queryClient.setQueryData<Notification[]>(unreadKey, (current) => current?.filter(keep(variables)))
            return { previous }
        },
        onError: (_error, _variables, context) => {
            queryClient.setQueryData(unreadKey, context?.previous)
        },
    })
}

export const useDismissNotification = () =>
    useOptimisticDismiss(
        (id: string) => client.PUT('/api/v1/notifications/dismiss', { body: { id } }),
        (id) => (notification) => notification.id !== id,
    )

/** One request for all of them: one per notification fails (and rolls back) with thousands of them. */
export const useDismissAllNotifications = () =>
    useOptimisticDismiss(
        () => client.PUT('/api/v1/notifications/dismiss-all'),
        () => () => false,
    )
