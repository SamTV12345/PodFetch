import { useQueryClient } from '@tanstack/react-query'
import { $api } from '@/client'
import { fallbackSettings } from '@/utils/durationLimit'

/**
 * A podcast's settings - its own, or while it has none the instance-wide ones
 * the server falls back to - and a way to save them. The duration limits are
 * part of them.
 */
export const usePodcastDurationLimits = (podcastId: string) => {
    const queryClient = useQueryClient()
    const params = { params: { path: { id: podcastId } } }
    // 404 means the podcast has no settings of its own yet.
    const own = $api.useQuery('get', '/api/v1/podcasts/{id}/settings', params, { retry: false })
    const instance = $api.useQuery('get', '/api/v1/settings')
    const save = $api.useMutation('put', '/api/v1/podcasts/{id}/settings', {
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['get', '/api/v1/podcasts/{id}/settings'] })
            // Hidden episodes may be shown again.
            void queryClient.invalidateQueries({ queryKey: ['get', '/api/v1/podcasts/{id}/episodes'] })
        },
    })

    const isLoading = own.isLoading || instance.isLoading
    const settings = own.data ?? (isLoading ? undefined : fallbackSettings(podcastId, instance.data))
    return { settings, save: save.mutateAsync, isSaving: save.isPending, params }
}
