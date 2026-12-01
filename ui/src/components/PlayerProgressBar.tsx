import React, { type FC, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCastRemote } from '../hooks/useCastRemote'
import { usePlaybackLogger } from '../hooks/usePlaybackLogger'
import useAudioPlayer, { type AudioPlayerPlay } from '../store/AudioPlayerSlice'
import { getAudioPlayer } from '../utils/audioPlayer'

type PlayerProgressBarProps = {
    className?: string
    currentPodcastEpisode?: AudioPlayerPlay
}

const convertToMinutes = (time: number | undefined) => {
    if (time === undefined) {
        return '00:00:00'
    }

    const timeToConvert = Number(time?.toFixed(0))
    const hours = Math.floor(timeToConvert / 3600)

    const minutes = Math.floor(timeToConvert / 60) % 60
    const seconds = timeToConvert % 60
    const minutes_p = String(minutes).padStart(2, '0')
    const hours_p = String(hours).padStart(2, '0')
    const seconds_p = String(seconds).padStart(2, '0')

    if (hours_p === '00') {
        return `${minutes_p}:${seconds_p.substring(0, 2)}`
    }

    return `${hours_p}:${minutes_p}:${seconds_p.substring(0, 2)}`
}

export const PlayerProgressBar: FC<PlayerProgressBarProps> = ({ className, currentPodcastEpisode }) => {
    const { t } = useTranslation()
    const logCurrentPlaybackTime = usePlaybackLogger()
    const cast = useCastRemote()
    const wrapper = useRef<HTMLDivElement>(null)
    const localMetadata = useAudioPlayer((state) => state.metadata)
    const localMinute = useAudioPlayer((state) => state.metadata?.currentTime)
    const metadata =
        cast.isCasting && cast.durationSecs > 0
            ? {
                  currentTime: cast.positionSecs,
                  duration: cast.durationSecs,
                  percentage: (cast.positionSecs / cast.durationSecs) * 100,
              }
            : localMetadata
    const minute = cast.isCasting ? cast.positionSecs : localMinute
    const [isDragging, setIsDragging] = useState(false)
    const [dragPercentage, setDragPercentage] = useState<number | null>(null)
    const setCurrentTimeUpdatePercentage = useAudioPlayer((state) => state.setCurrentTimeUpdatePercentage)

    const totalDuration = useMemo(() => {
        return convertToMinutes(metadata?.duration)
    }, [metadata?.duration])

    // While the user is dragging the thumb we want the time readout to
    // reflect where the thumb sits, not where the audio is still playing.
    // Without this the timestamp stays frozen at the actual currentTime
    // until mouseup, so dragging blindly to "exactly 10 minutes" is
    // impossible.
    const displayedSeconds = useMemo(() => {
        if (isDragging && dragPercentage !== null && metadata?.duration) {
            return (dragPercentage / 100) * metadata.duration
        }
        return minute
    }, [isDragging, dragPercentage, metadata?.duration, minute])

    const currentTime = useMemo(() => {
        return convertToMinutes(displayedSeconds)
    }, [displayedSeconds])

    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
        e.preventDefault()
        e.stopPropagation()
        setIsDragging(true)

        if (wrapper.current) {
            const offset = wrapper.current.getBoundingClientRect()
            const localX = e.clientX - offset.left
            const percentage = Math.max(0, Math.min(100, (localX / offset.width) * 100))
            setDragPercentage(percentage)
        }
    }

    /** Seeks to an absolute position (seconds), on the cast device or locally. */
    const seekTo = (seconds: number) => {
        if (!metadata) return
        const target = Math.max(0, Math.min(metadata.duration || 0, seconds))
        if (cast.isCasting) {
            void cast.seek(Math.floor(target))
            return
        }
        const audioPlayer = getAudioPlayer()
        if (audioPlayer) {
            audioPlayer.currentTime = target
        }
    }

    // Arrow keys already seek globally (see PlayerTimeControls); Home/End
    // jump to the start or the end while the slider has focus.
    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Home') {
            e.preventDefault()
            seekTo(0)
        } else if (e.key === 'End') {
            e.preventDefault()
            seekTo(metadata?.duration ?? 0)
        }
    }

    const handleWrapperClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (isDragging || !wrapper.current || !metadata) return

        e.preventDefault()
        e.stopPropagation()

        const offset = wrapper.current.getBoundingClientRect()
        const localX = e.clientX - offset.left
        const percentage = Math.max(0, Math.min(100, (localX / offset.width) * 100))

        if (cast.isCasting) {
            const newTime = Math.floor((percentage / 100) * (metadata.duration || 0))
            void cast.seek(newTime)
            return
        }

        const audioPlayer = getAudioPlayer()
        if (!audioPlayer) {
            return
        }
        const knownDuration =
            Number.isFinite(audioPlayer.duration) && audioPlayer.duration > 0 ? audioPlayer.duration : metadata.duration
        const newTime = Math.floor((percentage / 100) * knownDuration)
        audioPlayer.currentTime = newTime
        setCurrentTimeUpdatePercentage(percentage)

        if (currentPodcastEpisode) {
            logCurrentPlaybackTime(currentPodcastEpisode.podcastEpisode.episode_id, newTime)
        }
    }

    const rafRef = React.useRef<number | null>(null)

    // Effect events: the document listeners always see the latest drag state.
    const handleMouseMove = useEffectEvent((e: MouseEvent) => {
        if (!isDragging || !wrapper.current) return

        if (rafRef.current) {
            cancelAnimationFrame(rafRef.current)
        }

        rafRef.current = requestAnimationFrame(() => {
            if (!wrapper.current) return
            const offset = wrapper.current.getBoundingClientRect()
            const localX = e.clientX - offset.left
            const percentage = Math.max(0, Math.min(100, (localX / offset.width) * 100))
            setDragPercentage(percentage)
        })
    })

    const handleMouseUp = useEffectEvent(() => {
        if (isDragging && dragPercentage !== null && metadata) {
            if (cast.isCasting) {
                const newTime = Math.floor((dragPercentage / 100) * (metadata.duration || 0))
                void cast.seek(newTime)
                setIsDragging(false)
                setDragPercentage(null)
                return
            }
            const audioPlayer = getAudioPlayer()
            if (!audioPlayer) {
                return
            }
            const knownDuration =
                Number.isFinite(audioPlayer.duration) && audioPlayer.duration > 0
                    ? audioPlayer.duration
                    : metadata.duration
            const newTime = Math.floor((dragPercentage / 100) * knownDuration)
            audioPlayer.currentTime = newTime
            setCurrentTimeUpdatePercentage(dragPercentage)

            if (currentPodcastEpisode) {
                logCurrentPlaybackTime(currentPodcastEpisode.podcastEpisode.episode_id, newTime)
            }
        }
        setIsDragging(false)
        setDragPercentage(null)
    })

    useEffect(() => {
        if (isDragging) {
            document.addEventListener('mousemove', handleMouseMove, { passive: true })
            document.addEventListener('mouseup', handleMouseUp)

            return () => {
                document.removeEventListener('mousemove', handleMouseMove)
                document.removeEventListener('mouseup', handleMouseUp)
                if (rafRef.current) {
                    cancelAnimationFrame(rafRef.current)
                }
            }
        }
    }, [isDragging])

    const displayPercentage = Math.max(
        0,
        Math.min(100, isDragging && dragPercentage !== null ? dragPercentage : (metadata?.percentage ?? 0)),
    )

    return (
        <div aria-controls="playbar" className="flex items-center gap-3">
            <span className={`text-xs text-right ui-text w-12 ${className}`}>{currentTime}</span>

            <div
                className="grow ui-slider-surface cursor-pointer h-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--ring)"
                ref={wrapper}
                role="slider"
                tabIndex={0}
                aria-label={t('playback-position')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(displayPercentage)}
                aria-valuetext={`${currentTime} / ${totalDuration}`}
                onClick={handleWrapperClick}
                onKeyDown={handleKeyDown}
                onMouseDown={handleMouseDown}
            >
                <div className="relative ui-slider-fill h-1 text-right" style={{ width: `${displayPercentage}%` }}>
                    <span className="absolute -right-1 -top-1 ui-slider-fill h-3 w-3 rounded-full cursor-grab active:cursor-grabbing"></span>
                </div>
            </div>

            <div className={`text-xs ui-text w-12 ${className}`}>{totalDuration}</div>
        </div>
    )
}
