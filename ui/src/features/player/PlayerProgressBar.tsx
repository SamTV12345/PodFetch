import { type KeyboardEvent, type PointerEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { formatPlaybackTime, pointerPercentage } from './playerTime'
import { usePlayerControls } from './usePlayerControls'

/**
 * The playback position as a slider: click or drag to seek, Home and End
 * jump to the start and the end (the arrow keys seek page-wide).
 */
export const PlayerProgressBar = ({ className }: { className?: string }) => {
    const { t } = useTranslation()
    const { position, seekTo } = usePlayerControls()
    // Where the thumb is while dragging; the readout follows it, the audio only seeks on release.
    const [dragPercentage, setDragPercentage] = useState<number | null>(null)
    const duration = position?.duration ?? 0
    const percentage = Math.max(0, Math.min(100, dragPercentage ?? position?.percentage ?? 0))
    const shownTime = dragPercentage === null ? position?.currentTime : (dragPercentage / 100) * duration

    const percentageAt = (event: PointerEvent<HTMLDivElement>) =>
        pointerPercentage(event.clientX, event.currentTarget.getBoundingClientRect())

    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        event.preventDefault()
        // Keeps getting the pointer's moves while it leaves the bar.
        event.currentTarget.setPointerCapture?.(event.pointerId)
        setDragPercentage(percentageAt(event))
    }
    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        if (dragPercentage !== null) {
            setDragPercentage(percentageAt(event))
        }
    }
    const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
        if (dragPercentage === null) {
            return
        }
        seekTo((percentageAt(event) / 100) * duration)
        setDragPercentage(null)
    }
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault()
            seekTo(event.key === 'Home' ? 0 : duration)
        }
    }

    const current = formatPlaybackTime(shownTime)
    const total = formatPlaybackTime(duration)

    return (
        <div className="flex items-center gap-3">
            <span className={cn('text-xs text-right ui-text w-12', className)}>{current}</span>
            <div
                className="grow ui-slider-surface cursor-pointer h-1 touch-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--ring)"
                role="slider"
                tabIndex={0}
                aria-label={t('playback-position')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(percentage)}
                aria-valuetext={`${current} / ${total}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={() => setDragPercentage(null)}
                onKeyDown={onKeyDown}
            >
                <div className="relative ui-slider-fill h-1" style={{ width: `${percentage}%` }}>
                    <span className="absolute -right-1 -top-1 ui-slider-fill h-3 w-3 rounded-full cursor-grab active:cursor-grabbing" />
                </div>
            </div>
            <span className={cn('text-xs ui-text w-12', className)}>{total}</span>
        </div>
    )
}
