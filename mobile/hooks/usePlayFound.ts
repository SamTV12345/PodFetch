import { useQueryClient } from '@tanstack/react-query'
import { $api } from '@/client'
import type { components } from '@/schema'
import { useStore } from '@/store/store'

type Episode = components['schemas']['PodcastEpisodeDto']
type Podcast = components['schemas']['PodcastDto']

/** Plays an episode the search found: from a time in it, or from where it was left. */
export const usePlayFound = () => {
    const queryClient = useQueryClient()

    return async (episode: Episode, podcast?: Podcast, seconds?: number) => {
        const { podcastEpisodeRecord, audioPlayer, setIsPlaying, playEpisode } = useStore.getState()
        if (podcastEpisodeRecord?.podcastEpisode.episode_id === episode.episode_id && audioPlayer) {
            if (seconds !== undefined) audioPlayer.seekTo(seconds)
            audioPlayer.play()
            setIsPlaying(true)
            return
        }
        // Search results come without the listening history. An episode nobody started has none.
        const history = await queryClient
            .fetchQuery({
                ...$api.queryOptions('get', '/api/v1/podcasts/episode/{id}', {
                    params: { path: { id: episode.episode_id } },
                }),
                retry: false,
            })
            .catch(() => null)
        playEpisode(
            episode,
            podcast,
            seconds === undefined
                ? history
                : {
                      podcast: podcast?.rssfeed ?? '',
                      episode: episode.url,
                      timestamp: new Date().toISOString(),
                      guid: episode.guid,
                      action: 'play',
                      started: 0,
                      total: episode.total_time,
                      device: 'mobile',
                      ...history,
                      position: seconds,
                  },
        )
    }
}
