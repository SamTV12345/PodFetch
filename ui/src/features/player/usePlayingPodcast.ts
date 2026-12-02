import { $api } from '@/lib/http'
import { useCurrentEpisode } from './queue'

/** The podcast of the episode that is playing. */
export const usePlayingPodcast = () => {
    const podcastId = useCurrentEpisode()?.podcastEpisode.podcast_id
    return $api.useQuery(
        'get',
        '/api/v1/podcasts/{id}',
        { params: { path: { id: String(podcastId ?? '') } } },
        { enabled: podcastId !== undefined },
    ).data
}
