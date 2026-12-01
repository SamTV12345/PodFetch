import { useMutation, useQueryClient } from '@tanstack/react-query'
import { $api, client } from '@/lib/http'
import type { GroupLayout } from './syncGroups'

const syncGroupsKey = $api.queryOptions('get', '/api/v1/gpodder/sync-groups').queryKey

export const useSyncGroups = () => $api.useQuery('get', '/api/v1/gpodder/sync-groups')

/** Saves a complete group layout; the API answers with the groups as they are now. */
export const useSaveSyncGroups = () => {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: async (groups: GroupLayout) => {
            const { data } = await client.PUT('/api/v1/gpodder/sync-groups', { body: { groups } })
            if (!data) {
                throw new Error('Saving the sync groups returned nothing')
            }
            return data
        },
        onSuccess: (groups) => queryClient.setQueryData(syncGroupsKey, groups),
    })
}
