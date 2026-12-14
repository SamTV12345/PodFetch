import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent } from 'react'
import { $api } from '@/lib/http'
import useAudioPlayer from './AudioPlayerSlice'
import { applyVolume, resumeAmplifier } from './amplifier'
import { useMediaElement } from './PlayerProvider'
import { knownDuration } from './playerTime'
import { useCurrentEpisode } from './queue'
import { usePlaybackLogger } from './usePlaybackLogger'

/**
 * Mirrors the media element into the player store: playing or paused, time
 * and duration, volume (amplified above 100 %, see amplifier.ts). Saves the position when an episode plays to the end.
 */
export const useMediaElementSync = () => {
    const queryClient = useQueryClient()
    const logPosition = usePlaybackLogger()
    const media = useMediaElement()
    const episode = useCurrentEpisode()?.podcastEpisode
    const volume = useAudioPlayer((state) => state.volume)
    const playBackRate = useAudioPlayer((state) => state.playBackRate)

    useEffect(() => {
        applyVolume(media, volume)
    }, [media, volume])

    // load() resets playbackRate to defaultPlaybackRate, so set both: the
    // chosen speed then also holds for the next episode.
    useEffect(() => {
        media.defaultPlaybackRate = playBackRate
        media.playbackRate = playBackRate
    }, [media, playBackRate])

    const publishMetadata = useEffectEvent((media: HTMLMediaElement, duration?: number) => {
        const total = duration ?? knownDuration(media.duration, episode?.total_time ?? 0)
        useAudioPlayer.getState().setMetadata({
            currentTime: media.currentTime,
            duration: total,
            percentage: total > 0 ? (media.currentTime / total) * 100 : 0,
        })
    })

    /** Some streams never report a duration; then ask the server how long the episode is. */
    const lookUpDuration = useEffectEvent(async (media: HTMLMediaElement) => {
        if (!episode || !Number.isNaN(media.duration)) {
            return
        }
        const history = await queryClient
            .fetchQuery(
                $api.queryOptions('get', '/api/v1/podcasts/episode/{id}', {
                    params: { path: { id: episode.episode_id } },
                }),
            )
            .catch(() => undefined)
        publishMetadata(media, history?.total || undefined)
    })

    const onEnded = useEffectEvent(() => {
        if (episode) {
            logPosition(episode.episode_id, episode.total_time)
        }
    })

    useEffect(() => {
        const { setPlaying, setCurrentTimeUpdate } = useAudioPlayer.getState()
        const listeners: Record<string, () => void> = {
            play: () => resumeAmplifier(media),
            playing: () => setPlaying(true),
            pause: () => setPlaying(false),
            timeupdate: () =>
                useAudioPlayer.getState().metadata ? setCurrentTimeUpdate(media.currentTime) : publishMetadata(media),
            loadedmetadata: () => {
                publishMetadata(media)
                void lookUpDuration(media)
            },
            durationchange: () => publishMetadata(media),
            canplay: () => publishMetadata(media),
            ended: () => onEnded(),
        }
        for (const [event, listener] of Object.entries(listeners)) {
            media.addEventListener(event, listener)
        }
        return () => {
            for (const [event, listener] of Object.entries(listeners)) {
                media.removeEventListener(event, listener)
            }
        }
    }, [media])

    // The feed's duration stands in until the element knows the real one.
    const fallbackDuration = episode?.total_time ?? 0
    useEffect(() => {
        publishMetadata(media, knownDuration(media.duration, fallbackDuration))
    }, [media, fallbackDuration])
}
