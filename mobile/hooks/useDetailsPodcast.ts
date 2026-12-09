import { useLocalSearchParams } from 'expo-router'
import { $api } from '@/client'

/** The podcast of the current route with its episodes, and marking it as favorite. */
export const useDetailsPodcast = () => {
    const { id = '' } = useLocalSearchParams<{ id: string }>()
    const params = { params: { path: { id } } }

    const podcastDetailedData = $api.useQuery('get', '/api/v1/podcasts/{id}', params)
    const dataEpisodes = $api.useQuery('get', '/api/v1/podcasts/{id}/episodes', params)

    const updateFavored = $api.useMutation('put', '/api/v1/podcasts/favored', {
        // Waiting for the reload keeps an optimistic favorite from flickering back.
        onSuccess: () => podcastDetailedData.refetch(),
    })

    return { podcastDetailedData, dataEpisodes, updateFavored }
}
