import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import useAudioPlayer from './AudioPlayerSlice'
import { SKIPPED_TIME } from './constants'
import { useMediaElement } from './PlayerProvider'
import { nextSpeed } from './playerTime'
import { usePlayerControls } from './usePlayerControls'

type ControlButtonProps = {
    label: string
    onClick: () => void
    disabled?: boolean
    className?: string
    children: ReactNode
}

const ControlButton = ({ label, onClick, disabled, className, children }: ControlButtonProps) => (
    <button
        type="button"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={onClick}
        className={cn(
            'grid h-9 min-w-9 place-items-center rounded-full text-foreground/80 transition-colors hover:text-foreground active:scale-95 disabled:opacity-25 disabled:active:scale-100',
            className,
        )}
    >
        {children}
    </button>
)

type PlayerTimeControlsProps = {
    /** The bar's compact controls, or the big ones of the full player. */
    size?: 'bar' | 'large'
}

/** Skip back, previous, play/pause, next, skip forward. */
export const PlayerTimeControls = ({ size = 'bar' }: PlayerTimeControlsProps) => {
    const { t } = useTranslation()
    const controls = usePlayerControls()
    const large = size === 'large'
    const skipClass = large ? 'text-sm' : 'text-xs'
    const iconSize = large ? 20 : 16

    return (
        <div className={cn('flex items-center justify-center', large ? 'gap-5' : 'gap-3.5')}>
            <ControlButton
                label={t('skip-back-30')}
                onClick={() => controls.seekBy(-SKIPPED_TIME)}
                className={skipClass}
            >
                −{SKIPPED_TIME}
            </ControlButton>
            <ControlButton
                label={t('previous-episode')}
                onClick={controls.playPrevious}
                disabled={!controls.hasPrevious}
            >
                <SkipBack size={iconSize} fill="currentColor" aria-hidden="true" />
            </ControlButton>

            <button
                type="button"
                aria-label={t(controls.isPlaying ? 'pause' : 'play')}
                title={t(controls.isPlaying ? 'pause' : 'play')}
                className={cn(
                    'grid place-items-center rounded-full transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    large
                        ? 'h-16 w-16 bg-foreground text-background hover:bg-foreground/90'
                        : 'h-10 w-10 bg-primary text-primary-foreground hover:bg-primary/90',
                )}
                onClick={controls.togglePlay}
            >
                {controls.isPlaying ? (
                    <Pause size={large ? 22 : 14} fill="currentColor" aria-hidden="true" />
                ) : (
                    <Play size={large ? 22 : 14} fill="currentColor" className="translate-x-px" aria-hidden="true" />
                )}
            </button>

            <ControlButton label={t('next-episode')} onClick={controls.playNext} disabled={!controls.hasNext}>
                <SkipForward size={iconSize} fill="currentColor" aria-hidden="true" />
            </ControlButton>
            <ControlButton
                label={t('skip-forward-30')}
                onClick={() => controls.seekBy(SKIPPED_TIME)}
                className={skipClass}
            >
                +{SKIPPED_TIME}
            </ControlButton>
        </div>
    )
}

/** Cycles through the playback speeds. */
export const SpeedButton = ({ className }: { className?: string }) => {
    const { t } = useTranslation()
    const media = useMediaElement()
    const speed = useAudioPlayer((state) => state.playBackRate)
    const setPlaybackRate = useAudioPlayer((state) => state.setPlayBackRate)

    return (
        <button
            type="button"
            aria-label={t('playback-speed', { speed })}
            title={t('playback-speed', { speed })}
            onClick={() => {
                const next = nextSpeed(speed)
                media.playbackRate = next
                setPlaybackRate(next)
            }}
            // Fixed width, so nothing shifts when the speed changes.
            className={cn(
                'h-8 min-w-12 rounded-md border border-border bg-card px-2.5 text-xs tabular-nums text-foreground transition-colors hover:bg-accent',
                className,
            )}
        >
            {speed}×
        </button>
    )
}
