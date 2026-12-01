import { type FC, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SafeHtml } from '@/components/SafeHtml'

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
        <div className="relative leading-[1.75] mb-8 text-sm ui-text">
            <div ref={ref} id="summary" className={expanded ? '' : 'line-clamp-3'}>
                <SafeHtml html={html} />
            </div>
            {(overflowing || expanded) && (
                <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls="summary"
                    className="cursor-pointer underline ui-text-accent hover:ui-text-accent-hover"
                    onClick={() => setExpanded(!expanded)}
                >
                    {expanded ? t('show-less') : t('show-more')}
                </button>
            )}
        </div>
    )
}
