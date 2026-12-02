import { useQueryClient } from '@tanstack/react-query'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'

export type SavedFilter = components['schemas']['Filter']

const savedFilterKey = $api.queryOptions('get', '/api/v1/podcasts/filter').queryKey

/**
 * The user's podcast list filter (search text, sort order, favorites-only
 * timeline). The server saves it whenever the podcast search or the
 * timeline is requested with it, so pages wait for it before their first
 * request - one sent with defaults would overwrite it.
 */
export const useSavedFilter = () => $api.useQuery('get', '/api/v1/podcasts/filter')

/** Keeps the cached filter in step with what the page just requested (and the server saved). */
export const useRememberFilter = () => {
    const queryClient = useQueryClient()
    return (patch: Partial<SavedFilter>) =>
        queryClient.setQueryData<SavedFilter>(savedFilterKey, (saved) => (saved ? { ...saved, ...patch } : saved))
}
