import type { AudioStatus } from 'expo-audio'
import { useRef } from 'react'
import { useCastControls } from '@/hooks/useCastSession'
import { useStore } from '@/store/store'
import { skipTarget } from '@/utils/seek'

/** expo-audio needs a moment before it reports a new play state. */
const TOGGLE_DEBOUNCE_MS = 300

/**
 * Play/pause and progress for the local player or, while casting, the remote one.
 * Shared by the mini player and the full player so both behave the same.
 */
export const usePlayerControls = () => {
    const episodeRecord = useStore((state) => state.podcastEpisodeRecord)
    const isPlaying = useStore((state) => state.isPlaying)
    const audioPercent = useStore((state) => state.audioProgress)
    const audioPlayer = useStore((state) => state.audioPlayer)
    const setIsPlaying = useStore((state) => state.setIsPlaying)
    const castSession = useStore((state) => state.castSession)
    const castStatus = useStore((state) => state.castStatus)
    const { sendCommand } = useCastControls()
    const toggling = useRef(false)

    const isCasting = Boolean(castSession)
    const remoteIsPlaying = (castStatus?.state ?? castSession?.state) === 'playing'
    const remotePosition = castStatus?.position_secs ?? castSession?.position_secs ?? 0
    const totalSecs = episodeRecord?.podcastEpisode.total_time ?? 0
    const remotePercent = totalSecs > 0 ? (remotePosition / totalSecs) * 100 : 0

    const togglePlay = () => {
        if (isCasting) {
            sendCommand({ cmd: remoteIsPlaying ? 'pause' : 'resume' })
            return
        }
        if (toggling.current || !audioPlayer) return
        toggling.current = true
        if (isPlaying) {
            audioPlayer.pause()
            setIsPlaying(false)
        } else {
            audioPlayer.play()
            setIsPlaying(true)
        }
        setTimeout(() => {
            toggling.current = false
        }, TOGGLE_DEBOUNCE_MS)
    }

    return {
        episodeRecord,
        isCasting,
        isPlaying: isCasting ? remoteIsPlaying : isPlaying,
        percent: isCasting ? remotePercent : audioPercent,
        remotePosition,
        togglePlay,
        sendCommand,
    }
}

/**
 * Position, length and seeking for the full player; `status` is the local
 * player's, null while casting.
 */
export const useSeek = (status: AudioStatus | null) => {
    const audioPlayer = useStore((state) => state.audioPlayer)
    const { episodeRecord, isCasting, remotePosition, sendCommand } = usePlayerControls()

    const duration = isCasting ? episodeRecord?.podcastEpisode.total_time || 0 : status?.duration || 0
    const current = isCasting ? remotePosition : status?.currentTime || 0

    const seekTo = (seconds: number) => {
        if (isCasting) sendCommand({ cmd: 'seek', position_secs: seconds })
        else audioPlayer?.seekTo(seconds)
    }

    return {
        duration,
        current,
        seekTo,
        skip: (delta: number) => {
            if (!isCasting && !status) return
            seekTo(skipTarget(current, delta, duration))
        },
    }
}
