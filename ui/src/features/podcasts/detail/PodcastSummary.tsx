import { type FC, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SafeHtml } from '@/components/SafeHtml'
import { cn } from '@/lib/utils'

/** The podcast's description, cut to three lines with "show more" when it is longer. */
export const PodcastSummary: FC<{ html: string }> = ({ html }) => {
    const { t } = useTranslation()
    const [expanded, setExpanded] = useState(false)
    const [overflowing, setOverflowing] = useState(false)
    const ref = useRef<HTMLDivElement>(null)

    // Measure after layout (and on resize) whether the clamped text is cut off.
    useLayoutEffect(() => {
        const element = ref.current
        if (!element) return
        const measure = () => setOverflowing(element.scrollHeight > element.clientHeight)
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        return () => observer.disconnect()
    }, [])

    return (
        <div className="relative max-w-155 text-[0.9375rem] leading-relaxed text-muted-foreground">
            <div ref={ref} id="summary" className={cn('[&_a]:text-primary', !expanded && 'line-clamp-3')}>
                <SafeHtml html={html} />
            </div>
            {(overflowing || expanded) && (
                <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls="summary"
                    className="cursor-pointer underline text-foreground hover:text-foreground/70"
                    onClick={() => setExpanded(!expanded)}
                >
                    {expanded ? t('show-less') : t('show-more')}
                </button>
            )}
        </div>
    )
}
