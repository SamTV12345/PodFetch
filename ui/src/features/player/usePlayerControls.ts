import { useQueryClient } from '@tanstack/react-query'
import { updateEpisode, withPosition } from '@/features/episodes/api'
import useAudioPlayer from './AudioPlayerSlice'
import { useMediaElement } from './PlayerProvider'
import { clampPosition, knownDuration } from './playerTime'
import { useCastRemote } from './useCastRemote'
import { usePlayback } from './usePlayback'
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
    const media = useMediaElement()
    const { playQueued } = usePlayback()
    const queue = useAudioPlayer((state) => state.queue)
    const index = useAudioPlayer((state) => state.currentIndex)
    const localPosition = useAudioPlayer((state) => state.metadata)
    const localPlaying = useAudioPlayer((state) => state.isPlaying)
    const setCurrentTime = useAudioPlayer((state) => state.setCurrentTimeUpdate)

    const episodeId = index === undefined ? undefined : queue[index]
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
        void media.play().catch(() => {})
    }

    const pause = () => {
        if (cast.isCasting) {
            void cast.pause()
            return
        }
        if (!media.paused) {
            savePosition(media.currentTime)
            media.pause()
        }
    }

    const seekTo = (seconds: number) => {
        if (cast.isCasting) {
            void cast.seek(Math.floor(clampPosition(seconds, cast.durationSecs)))
            return
        }
        const target = clampPosition(seconds, knownDuration(media.duration, localPosition?.duration ?? 0))
        media.currentTime = target
        setCurrentTime(target)
        savePosition(target)
    }

    const currentTime = () => (cast.isCasting ? cast.positionSecs : media.currentTime)
    const hasPrevious = index !== undefined && index > 0
    const hasNext = index !== undefined && index < queue.length - 1

    return {
        isPlaying,
        position,
        play,
        pause,
        togglePlay: () => {
            const playing = cast.isCasting ? isPlaying : !media.paused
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
            if (hasPrevious) void playQueued(queue, index - 1, 'resume-or-restart')
        },
        playNext: () => {
            if (hasNext) void playQueued(queue, index + 1, 'resume-or-restart')
        },
    }
}

export type PlayerControls = ReturnType<typeof usePlayerControls>
