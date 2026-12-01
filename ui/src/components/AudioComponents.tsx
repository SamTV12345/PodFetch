import { useQueryClient } from '@tanstack/react-query'
import { Activity, useEffect, useState } from 'react'
import type { AudioAmplifier } from '../models/AudioAmplifier'
import useAudioPlayer from '../store/AudioPlayerSlice'
import useCommon from '../store/CommonSlice'
import { $api } from '../utils/http'
import { handlePlayofEpisode } from '../utils/PlayHandler'
import { AudioPlayer } from './AudioPlayer'
import { DetailedAudioPlayer } from './DetailedAudioPlayer'

export const AudioComponents = () => {
    const detailedAudioPodcastOpen = useCommon((state) => state.detailedAudioPlayerOpen)
    const [audioAmplifier, setAudioAmplifier] = useState<AudioAmplifier>()
    const currentPodcastEpisodeIndex = useAudioPlayer((state) => state.currentPodcastEpisodeIndex)
    const currentPodcastEpisodes = useAudioPlayer((state) => state.queue)
    const queryClient = useQueryClient()
    const currentEpisode =
        currentPodcastEpisodeIndex == null ? undefined : currentPodcastEpisodes[currentPodcastEpisodeIndex]
    const currentEpisodeId = currentEpisode?.podcastEpisode.episode_id

    // Load the playing episode's saved position and chapters when the episode
    // changes - not on every queue update (a new position or download status
    // would otherwise reload it and could re-open the "already played" dialog).
    useEffect(() => {
        // Read the episode from the store rather than closing over it, so the
        // effect depends on the episode id only.
        const episode = useAudioPlayer
            .getState()
            .queue.find((item) => item.podcastEpisode.episode_id === currentEpisodeId)?.podcastEpisode
        if (!episode) {
            return
        }
        let cancelled = false
        const load = async () => {
            const chapters = await queryClient
                .fetchQuery(
                    $api.queryOptions('get', '/api/v1/podcasts/episodes/{id}/chapters', {
                        params: { path: { id: episode.id } },
                    }),
                )
                .catch(() => [])
            const history = await queryClient
                .fetchQuery({
                    ...$api.queryOptions('get', '/api/v1/podcasts/episode/{id}', {
                        params: { path: { id: episode.episode_id } },
                    }),
                    staleTime: 0,
                })
                .catch(() => undefined)
            if (cancelled) {
                return
            }
            const loaded = handlePlayofEpisode(episode, chapters ?? [], history ?? undefined)
            if (loaded) {
                useAudioPlayer.setState({ loadedPodcastEpisode: loaded })
            }
        }
        void load()
        return () => {
            cancelled = true
        }
    }, [currentEpisodeId, queryClient])

    return (
        <>
            <AudioPlayer audioAmplifier={audioAmplifier} setAudioAmplifier={setAudioAmplifier} />
            <Activity mode={detailedAudioPodcastOpen ? 'visible' : 'hidden'}>
                <DetailedAudioPlayer audioAmplifier={audioAmplifier} setAudioAmplifier={setAudioAmplifier} />
            </Activity>
        </>
    )
}
