import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { syncService } from '@/store/syncService'
import { offlineKeys } from './offlineKeys'

/** Whether the device is online, shared by every screen that asks. */
export function useNetworkStatus() {
    const queryClient = useQueryClient()

    const query = useQuery({
        queryKey: offlineKeys.online(),
        queryFn: () => syncService.isOnline(),
        // Changes arrive through the subscription below.
        staleTime: Number.POSITIVE_INFINITY,
    })

    useEffect(
        () => syncService.subscribeToOnlineStatus((online) => queryClient.setQueryData(offlineKeys.online(), online)),
        [queryClient],
    )

    return {
        isOnline: query.data ?? true,
        isChecking: query.isPending,
        refresh: async () => (await query.refetch()).data ?? false,
    }
}
