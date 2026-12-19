import { useQueryClient } from '@tanstack/react-query'
import { $api } from '@/client'

/** Marks an episode played/unplayed on the server and refreshes the lists. */
export const useMarkPlayed = () => {
    const qc = useQueryClient()
    return $api.useMutation('put', '/api/v1/podcasts/episode/{id}/played', {
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['get', '/api/v1/podcasts/timeline'] })
            qc.invalidateQueries({ queryKey: ['get', '/api/v1/podcasts/episode/lastwatched'] })
            qc.invalidateQueries({ queryKey: ['get', '/api/v1/podcasts'] })
        },
    })
}
