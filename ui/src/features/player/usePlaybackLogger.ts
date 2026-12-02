import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'

/** Returns a stable function that saves the listening position (in seconds) of an episode. */
export const usePlaybackLogger = () => {
    const queryClient = useQueryClient()
    const { mutate } = $api.useMutation('post', '/api/v1/podcasts/episode', {
        // "Continue listening" on the home page follows along.
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getKey('/api/v1/podcasts/episode/lastwatched') }),
    })

    return useCallback(
        (episodeId: string, timeInSeconds: number) => {
            mutate({ body: { podcastEpisodeId: episodeId, time: Math.round(timeInSeconds) } })
        },
        [mutate],
    )
}
