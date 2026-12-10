import { type KeyboardEvent, type PointerEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { chapterMarks, usePlayingChapters } from './chapters'
import { formatPlaybackTime, pointerPercentage } from './playerTime'
import { segmentRanges, usePlayingSkipSegments } from './skipSegments'
import { usePlayerControls } from './usePlayerControls'

/**
 * The playback position as a slider: click or drag to seek, Home and End
 * jump to the start and the end (the arrow keys seek page-wide).
 */
type PlayerProgressBarProps = {
    /** Times beside the bar (the player bar) or under it (the full player). */
    layout?: 'inline' | 'stacked'
    className?: string
}

export const PlayerProgressBar = ({ layout = 'inline', className }: PlayerProgressBarProps) => {
    const { t } = useTranslation()
    const { position, seekTo } = usePlayerControls()
    const chapters = usePlayingChapters()
    const skipped = usePlayingSkipSegments()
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
    const remaining = `−${formatPlaybackTime(duration - (shownTime ?? 0))}`

    const bar = (
        <div
            className="group relative h-4 grow cursor-pointer touch-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
            <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-border" />
            {/* Ads and other segments the player skips: a lighter stretch of the track. */}
            {segmentRanges(skipped, duration).map((range) => (
                <span
                    key={range.uuid}
                    aria-hidden="true"
                    data-testid="skipped-segment"
                    className="absolute top-1/2 h-1 -translate-y-1/2 bg-muted-foreground/40"
                    style={{ left: `${range.left}%`, width: `${range.width}%` }}
                />
            ))}
            <span
                className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary"
                style={{ width: `${percentage}%` }}
            />
            {/* Chapters: a small gap in the track where each one starts. */}
            {chapterMarks(chapters, duration).map((mark) => (
                <span
                    key={mark}
                    aria-hidden="true"
                    className="absolute top-1/2 h-1.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-background"
                    style={{ left: `${mark}%` }}
                />
            ))}
            <span
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full bg-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 active:cursor-grabbing"
                style={{ left: `${percentage}%` }}
            />
        </div>
    )

    if (layout === 'stacked') {
        return (
            <div className={cn('flex flex-col gap-1', className)}>
                {bar}
                <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
                    <span>{current}</span>
                    <span>{remaining}</span>
                </div>
            </div>
        )
    }

    return (
        <div className={cn('flex items-center gap-2.5 text-xs tabular-nums text-muted-foreground', className)}>
            <span className="w-12 text-right">{current}</span>
            {bar}
            <span className="w-12">{remaining}</span>
        </div>
    )
}
