import { useQueryClient } from '@tanstack/react-query'
import { Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward } from 'lucide-react'
import { type FC, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { updateEpisode, withPosition } from '../api/episodes'
import { useCastRemote } from '../hooks/useCastRemote'
import { useKeyDown } from '../hooks/useKeyDown'
import { usePlaybackLogger } from '../hooks/usePlaybackLogger'
import { cn } from '../lib/utils'
import useAudioPlayer, { type AudioPlayerPlay } from '../store/AudioPlayerSlice'
import { getAudioPlayer, startAudioPlayer } from '../utils/audioPlayer'
import { SKIPPED_TIME } from '../utils/Utilities'

type PlayerTimeControlsProps = {
    currentPodcastEpisode?: AudioPlayerPlay
}

const SPEED_STEPS = [0.5, 1, 1.1, 1.25, 1.5, 2, 2.5, 3]

export const PlayerTimeControls: FC<PlayerTimeControlsProps> = ({ currentPodcastEpisode }) => {
    const { t } = useTranslation()
    const logCurrentPlaybackTime = usePlaybackLogger()
    const cast = useCastRemote()
    const queryClient = useQueryClient()
    const episodes = useAudioPlayer((state) => state.queue)
    const isPlaying = useAudioPlayer((state) => state.isPlaying)
    const speed = useAudioPlayer((state) => state.playBackRate)
    const time = useAudioPlayer((state) => state.metadata?.currentTime)
    const setCurrentPodcastEpisode = useAudioPlayer((state) => state.setCurrentPodcastEpisode)
    const setPlaybackRate = useAudioPlayer((state) => state.setPlayBackRate)

    const [hasPrevious, index, hasNext] = useMemo(() => {
        if (!currentPodcastEpisode) {
            return [false, -1, false]
        }
        const index = episodes.findIndex((e) => e.podcastEpisode.id === currentPodcastEpisode?.podcastEpisode.id)

        return [index > 0, index, index < episodes.length - 1]
    }, [episodes, currentPodcastEpisode])

    const skipToPreviousEpisode = () => {
        if (currentPodcastEpisode === undefined) return

        if (index === -1) return

        if (index === 0) return

        switchToEpisodes(index - 1)
    }

    useEffect(() => {
        const audioPlayer = getAudioPlayer()
        if (!audioPlayer) {
            return
        }
        audioPlayer.onended = () => {
            if (currentPodcastEpisode === undefined) return
            logCurrentPlaybackTime(
                currentPodcastEpisode!.podcastEpisode.episode_id,
                currentPodcastEpisode!.podcastEpisode.total_time,
            )
        }
    }, [currentPodcastEpisode])

    const skipToNextEpisode = () => {
        if (currentPodcastEpisode === undefined) return

        const index = episodes.findIndex((e) => e.podcastEpisode.id === currentPodcastEpisode.podcastEpisode.id)

        if (index === -1) return

        if (index === episodes.length + 1) return

        switchToEpisodes(index + 1)
    }

    const switchToEpisodes = async (index: number) => {
        const nextEpisode = episodes[index]
        if (!nextEpisode) return
        setCurrentPodcastEpisode(index)
        await startAudioPlayer(nextEpisode.podcastEpisode.local_url, nextEpisode.podcastHistoryItem?.position ?? 0)
    }

    const handleButton = () => {
        if (cast.isCasting) {
            if (cast.state === 'playing' || cast.state === 'buffering') {
                void cast.pause()
            } else {
                void cast.resume()
            }
            return
        }
        const audioPlayer = getAudioPlayer()
        if (!audioPlayer) {
            return
        }

        if (audioPlayer.paused) {
            void audioPlayer.play().catch(() => {})
        } else {
            if (time && currentPodcastEpisode) {
                logCurrentPlaybackTime(currentPodcastEpisode.podcastEpisode.episode_id, time)
                updateEpisode(queryClient, currentPodcastEpisode.podcastEpisode.episode_id, (e) =>
                    withPosition(e, time),
                )
            }

            audioPlayer.pause()
        }
    }

    const changeSpeed = () => {
        const audioPlayer = getAudioPlayer()
        if (!audioPlayer) {
            return
        }

        const currentIndex = SPEED_STEPS.indexOf(speed)

        if (currentIndex === SPEED_STEPS.length - 1) {
            audioPlayer.playbackRate = SPEED_STEPS[0]!
            setPlaybackRate(SPEED_STEPS[0]!)
            return
        }

        audioPlayer.playbackRate = SPEED_STEPS[currentIndex + 1]!
        setPlaybackRate(SPEED_STEPS[currentIndex + 1]!)
    }

    const seekForward = () => {
        if (cast.isCasting) {
            const max = cast.durationSecs > 0 ? cast.durationSecs : Infinity
            void cast.seek(Math.min(max, cast.positionSecs + SKIPPED_TIME))
            return
        }
        const audioPlayer = getAudioPlayer()
        if (!audioPlayer) {
            return
        }

        if (audioPlayer.currentTime + SKIPPED_TIME < audioPlayer.duration) {
            audioPlayer.currentTime += SKIPPED_TIME
        }
    }

    const seekBackward = () => {
        if (cast.isCasting) {
            void cast.seek(Math.max(0, cast.positionSecs - SKIPPED_TIME))
            return
        }
        const audioPlayer = getAudioPlayer()
        if (!audioPlayer) {
            return
        }

        if (audioPlayer.currentTime - SKIPPED_TIME > 0) {
            audioPlayer.currentTime -= SKIPPED_TIME
        } else {
            audioPlayer.currentTime = 0
        }
    }

    useKeyDown(seekBackward, ['j', 'ArrowLeft'], false)

    useKeyDown(seekForward, ['l', 'ArrowRight'], false)

    useKeyDown(handleButton, ['k', ' '], false)

    const isCurrentlyPlaying = cast.isCasting ? cast.state === 'playing' || cast.state === 'buffering' : isPlaying

    return (
        <div className="flex items-center justify-center gap-6">
            {/* Skip back 30s */}
            <button
                type="button"
                onClick={() => seekBackward()}
                className="relative cursor-pointer ui-text hover:ui-text-hover active:scale-90"
                aria-label={t('skip-back-30')}
                title={t('skip-back-30')}
            >
                <RotateCcw size={26} aria-hidden="true" />
                <span className="absolute inset-0 grid place-items-center text-[8px] font-bold mt-0.5">30</span>
            </button>

            {/* Previous */}
            <button
                type="button"
                aria-label={t('previous-episode')}
                title={t('previous-episode')}
                disabled={!hasPrevious}
                className={cn(
                    'cursor-pointer ui-text hover:ui-text-hover active:scale-90',
                    hasPrevious ? '' : 'opacity-10',
                )}
                onClick={() => skipToPreviousEpisode()}
            >
                <SkipBack size={30} fill="currentColor" aria-hidden="true" />
            </button>

            {/* Play/pause */}
            <button
                type="button"
                aria-label={t(isCurrentlyPlaying ? 'pause' : 'play')}
                title={t(isCurrentlyPlaying ? 'pause' : 'play')}
                className="flex items-center justify-center ui-bg-foreground hover:bg-(--fg-color-hover) cursor-pointer h-10 w-10 lg:h-12 lg:w-12 rounded-full active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)"
                onClick={() => handleButton()}
            >
                {isCurrentlyPlaying ? (
                    <Pause size={22} fill="currentColor" className="ui-text-inverse" aria-hidden="true" />
                ) : (
                    <Play size={22} fill="currentColor" className="ui-text-inverse ml-0.5" aria-hidden="true" />
                )}
            </button>

            {/* Next */}
            <button
                type="button"
                aria-label={t('next-episode')}
                title={t('next-episode')}
                disabled={!hasNext}
                className={cn(
                    'cursor-pointer ui-text hover:ui-text-hover active:scale-90',
                    hasNext ? '' : 'opacity-10',
                )}
                onClick={() => skipToNextEpisode()}
            >
                <SkipForward size={30} fill="currentColor" aria-hidden="true" />
            </button>

            {/* Skip forward 30s */}
            <button
                type="button"
                onClick={() => seekForward()}
                className="relative cursor-pointer ui-text hover:ui-text-hover active:scale-90"
                aria-label={t('skip-forward-30')}
                title={t('skip-forward-30')}
            >
                <RotateCw size={26} aria-hidden="true" />
                <span className="absolute inset-0 grid place-items-center text-[8px] font-bold mt-0.5">30</span>
            </button>

            {/* Speed fixed width to prevent layout shift when value changes */}
            <button
                type="button"
                aria-label={t('playback-speed', { speed })}
                title={t('playback-speed', { speed })}
                className="cursor-pointer text-sm ui-text hover:ui-text-hover w-8"
                onClick={() => changeSpeed()}
            >
                {speed}x
            </button>
        </div>
    )
}
