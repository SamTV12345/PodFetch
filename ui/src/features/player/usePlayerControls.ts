import { useQueryClient } from '@tanstack/react-query'
import { updateEpisode, withPosition } from '@/features/episodes/api'
import useAudioPlayer from './AudioPlayerSlice'
import { getAudioPlayer } from './audioPlayer'
import { playFromList } from './playback'
import { clampPosition, knownDuration } from './playerTime'
import { useCastRemote } from './useCastRemote'
import { usePlaybackLogger } from './usePlaybackLogger'

export type PlaybackPosition = { currentTime: number; duration: number; percentage: number }

/**
 * Play, pause, seek and skip, for whatever is playing: the local media
 * element or, while casting, the cast device.
 */
export const usePlayerControls = () => {
    const cast = useCastRemote()
    const queryClient = useQueryClient()
    const logPosition = usePlaybackLogger()
    const queue = useAudioPlayer((state) => state.queue)
    const index = useAudioPlayer((state) => state.currentPodcastEpisodeIndex)
    const localPosition = useAudioPlayer((state) => state.metadata)
    const localPlaying = useAudioPlayer((state) => state.isPlaying)
    const setCurrentTime = useAudioPlayer((state) => state.setCurrentTimeUpdate)

    const episodeId = index === undefined ? undefined : queue[index]?.podcastEpisode.episode_id
    const isPlaying = cast.isCasting ? cast.state === 'playing' || cast.state === 'buffering' : localPlaying
    const position: PlaybackPosition | undefined =
        cast.isCasting && cast.durationSecs > 0
            ? {
                  currentTime: cast.positionSecs,
                  duration: cast.durationSecs,
                  percentage: (cast.positionSecs / cast.durationSecs) * 100,
              }
            : localPosition

    /** Saves where the user is, on the server and in the cached episode lists. */
    const savePosition = (seconds: number) => {
        if (!episodeId) {
            return
        }
        logPosition(episodeId, seconds)
        updateEpisode(queryClient, episodeId, (episode) => withPosition(episode, seconds))
    }

    const play = () => {
        if (cast.isCasting) {
            void cast.resume()
            return
        }
        void getAudioPlayer()
            ?.play()
            .catch(() => {})
    }

    const pause = () => {
        if (cast.isCasting) {
            void cast.pause()
            return
        }
        const media = getAudioPlayer()
        if (media && !media.paused) {
            savePosition(media.currentTime)
            media.pause()
        }
    }

    const seekTo = (seconds: number) => {
        if (cast.isCasting) {
            void cast.seek(Math.floor(clampPosition(seconds, cast.durationSecs)))
            return
        }
        const media = getAudioPlayer()
        if (!media) {
            return
        }
        const target = clampPosition(seconds, knownDuration(media.duration, localPosition?.duration ?? 0))
        media.currentTime = target
        setCurrentTime(target)
        savePosition(target)
    }

    const currentTime = () => (cast.isCasting ? cast.positionSecs : (getAudioPlayer()?.currentTime ?? 0))
    const hasPrevious = index !== undefined && index > 0
    const hasNext = index !== undefined && index < queue.length - 1

    return {
        isPlaying,
        position,
        play,
        pause,
        togglePlay: () => {
            const playing = cast.isCasting ? isPlaying : getAudioPlayer()?.paused === false
            if (playing) {
                pause()
            } else {
                play()
            }
        },
        seekTo,
        seekBy: (seconds: number) => seekTo(currentTime() + seconds),
        hasPrevious,
        hasNext,
        playPrevious: () => {
            if (hasPrevious) void playFromList(queue, index - 1)
        },
        playNext: () => {
            if (hasNext) void playFromList(queue, index + 1)
        },
    }
}

export type PlayerControls = ReturnType<typeof usePlayerControls>
