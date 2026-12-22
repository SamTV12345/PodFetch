import { $api } from '@/client'
import { useStore } from '@/store/store'

const MINUTES = 60_000

/** The chapters of an episode, and whether there is a transcript to read. */
export const useEpisodeContents = (episodeId: string | undefined) => {
    const offline = useStore((state) => state.offlineMode)
    const params = { params: { path: { id: episodeId ?? '' } } }
    const options = { enabled: Boolean(episodeId) && !offline, staleTime: 5 * MINUTES }
    const chapters = $api.useQuery('get', '/api/v1/podcasts/episodes/{id}/chapters', params, options)
    // Only the list: the text of a long episode is loaded when someone reads it.
    const transcripts = $api.useQuery('get', '/api/v1/podcasts/episodes/{id}/transcripts', params, options)

    return {
        chapters: chapters.data ?? [],
        hasTranscript: transcripts.data?.some((transcript) => transcript.status === 'parsed') ?? false,
    }
}
