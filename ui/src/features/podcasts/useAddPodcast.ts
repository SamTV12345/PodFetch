import { useTranslation } from 'react-i18next'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'

/**
 * The API still requires a numeric `userId` when adding from a directory, but
 * ignores it (the signed-in user subscribes). Any value works.
 */
const IGNORED_USER_ID = 0

/**
 * Subscribes to podcasts by feed URL or by their iTunes / Podcast Index id and
 * confirms it. Failures are already reported by the HTTP middleware; the
 * returned promises reject so callers can stay open on failure.
 */
export const useAddPodcast = () => {
    const { t } = useTranslation()
    const byFeed = $api.useMutation('post', '/api/v1/podcasts/feed')
    const fromItunes = $api.useMutation('post', '/api/v1/podcasts/itunes')
    const fromPodindex = $api.useMutation('post', '/api/v1/podcasts/podindex')

    const confirm = (name: string) => enqueueSnackbar(t('new-podcast-added', { name }), { variant: 'success' })

    return {
        addByFeedUrl: async (rssFeedUrl: string) => {
            const podcast = await byFeed.mutateAsync({ body: { rssFeedUrl } })
            confirm(podcast?.name ?? rssFeedUrl)
        },
        addFromDirectory: async (directory: 'itunes' | 'podindex', trackId: number, name: string) => {
            const add = directory === 'itunes' ? fromItunes : fromPodindex
            await add.mutateAsync({ body: { trackId, userId: IGNORED_USER_ID } })
            confirm(name)
        },
        isAdding: byFeed.isPending || fromItunes.isPending || fromPodindex.isPending,
    }
}
