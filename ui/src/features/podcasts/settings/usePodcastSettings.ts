import { useQueryClient } from '@tanstack/react-query'
import { generatePodcastDefaultSettings } from '@/features/settings/PodcastDefaultSettings'
import { $api } from '@/lib/http'
import type { components } from '../../../../schema'

export type PodcastSetting = components['schemas']['PodcastSetting']

/** Fields with server-side defaults are optional in the schema; the form needs them all. */
const withDefaults = (settings: PodcastSetting): PodcastSetting => ({
    ...settings,
    nfoFormat: settings.nfoFormat ?? 'off',
    coverFilename: settings.coverFilename ?? 'image',
    autoTranscribe: settings.autoTranscribe ?? false,
    downloadQuality: settings.downloadQuality ?? 'audio',
    pollingInterval: settings.pollingInterval ?? null,
    minDurationSeconds: settings.minDurationSeconds ?? null,
    maxDurationSeconds: settings.maxDurationSeconds ?? null,
})

/**
 * A podcast's own settings, or - while it has none - the instance-wide ones
 * the backend falls back to (issue #2141), and a way to save them.
 */
export const usePodcastSettings = (podcastId: string) => {
    const queryClient = useQueryClient()
    const settingsQueryOptions = $api.queryOptions(
        'get',
        '/api/v1/podcasts/{id}/settings',
        { params: { path: { id: podcastId } } },
        { retry: false },
    )
    const podcastSettings = $api.useQuery(
        'get',
        '/api/v1/podcasts/{id}/settings',
        { params: { path: { id: podcastId } } },
        { retry: false },
    )
    const globalSettings = $api.useQuery('get', '/api/v1/settings')
    const updateMutation = $api.useMutation('put', '/api/v1/podcasts/{id}/settings')

    const isLoading = podcastSettings.isLoading || globalSettings.isLoading
    const settings = podcastSettings.data
        ? withDefaults(podcastSettings.data)
        : isLoading
          ? undefined
          : generatePodcastDefaultSettings(podcastId, globalSettings.data)

    const save = async (draft: PodcastSetting) => {
        const saved = await updateMutation.mutateAsync({ body: draft, params: { path: { id: podcastId } } })
        queryClient.setQueryData(settingsQueryOptions.queryKey, saved ?? draft)
    }

    return { settings, save, isSaving: updateMutation.isPending }
}
