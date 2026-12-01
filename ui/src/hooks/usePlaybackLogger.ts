import { useCallback } from 'react'
import { $api } from '../utils/http'

/** Returns a stable function that saves the listening position (in seconds) of an episode. */
export const usePlaybackLogger = () => {
    const { mutate } = $api.useMutation('post', '/api/v1/podcasts/episode')

    return useCallback(
        (episodeId: string, timeInSeconds: number) => {
            mutate({ body: { podcastEpisodeId: episodeId, time: Math.round(timeInSeconds) } })
        },
        [mutate],
    )
}
