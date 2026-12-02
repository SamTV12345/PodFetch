import { Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward } from 'lucide-react'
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
            'cursor-pointer text-foreground hover:text-muted-foreground active:scale-90 disabled:opacity-10',
            className,
        )}
    >
        {children}
    </button>
)

const SkipTimeIcon = ({ forward }: { forward: boolean }) => {
    const Icon = forward ? RotateCw : RotateCcw
    return (
        <>
            <Icon size={26} aria-hidden="true" />
            <span className="absolute inset-0 grid place-items-center text-[8px] font-bold mt-0.5">{SKIPPED_TIME}</span>
        </>
    )
}

export const PlayerTimeControls = () => {
    const { t } = useTranslation()
    const controls = usePlayerControls()
    const media = useMediaElement()
    const speed = useAudioPlayer((state) => state.playBackRate)
    const setPlaybackRate = useAudioPlayer((state) => state.setPlayBackRate)

    const changeSpeed = () => {
        const next = nextSpeed(speed)
        media.playbackRate = next
        setPlaybackRate(next)
    }

    return (
        <div className="flex items-center justify-center gap-6">
            <ControlButton
                label={t('skip-back-30')}
                onClick={() => controls.seekBy(-SKIPPED_TIME)}
                className="relative"
            >
                <SkipTimeIcon forward={false} />
            </ControlButton>

            <ControlButton
                label={t('previous-episode')}
                onClick={controls.playPrevious}
                disabled={!controls.hasPrevious}
            >
                <SkipBack size={30} fill="currentColor" aria-hidden="true" />
            </ControlButton>

            <button
                type="button"
                aria-label={t(controls.isPlaying ? 'pause' : 'play')}
                title={t(controls.isPlaying ? 'pause' : 'play')}
                className="flex items-center justify-center bg-foreground hover:bg-(--fg-color-hover) cursor-pointer h-10 w-10 lg:h-12 lg:w-12 rounded-full active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                onClick={controls.togglePlay}
            >
                {controls.isPlaying ? (
                    <Pause size={22} fill="currentColor" className="text-background" aria-hidden="true" />
                ) : (
                    <Play size={22} fill="currentColor" className="text-background ml-0.5" aria-hidden="true" />
                )}
            </button>

            <ControlButton label={t('next-episode')} onClick={controls.playNext} disabled={!controls.hasNext}>
                <SkipForward size={30} fill="currentColor" aria-hidden="true" />
            </ControlButton>

            <ControlButton
                label={t('skip-forward-30')}
                onClick={() => controls.seekBy(SKIPPED_TIME)}
                className="relative"
            >
                <SkipTimeIcon forward />
            </ControlButton>

            {/* Fixed width, so the controls do not shift when the speed changes. */}
            <ControlButton label={t('playback-speed', { speed })} onClick={changeSpeed} className="text-sm w-8">
                {speed}x
            </ControlButton>
        </div>
    )
}
