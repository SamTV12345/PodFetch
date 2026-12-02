import { type FC, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { $api } from '@/lib/http'
import { cn } from '@/lib/utils'
import type { components } from '../../../schema'
import useAudioPlayer from './AudioPlayerSlice'
import { usePlayback } from './usePlayback'

type PodcastEpisodeTranscriptProps = {
    podcastEpisode: components['schemas']['PodcastEpisodeDto']
    className?: string
}

export const formatTimestamp = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

type Segment = components['schemas']['TranscriptSegmentDto']

/** The segment being spoken at `currentMs`: the last one that started, unless a later one also covers the time. */
export const activeSegment = (segments: Segment[], currentMs: number) => {
    let active: number | undefined
    for (const segment of segments) {
        if (segment.startMs != null && segment.startMs <= currentMs) {
            if (segment.endMs == null || currentMs < segment.endMs || active === undefined) {
                active = segment.idx
            }
        }
    }
    return active
}

export const PodcastEpisodeTranscript: FC<PodcastEpisodeTranscriptProps> = ({ podcastEpisode, className }) => {
    const { t } = useTranslation()
    const { playEpisode } = usePlayback()
    const [autoScroll, setAutoScroll] = useState(true)
    const currentTime = useAudioPlayer((state) => state.metadata?.currentTime)
    const activeSegmentRef = useRef<HTMLLIElement | null>(null)

    const transcript = $api.useQuery(
        'get',
        '/api/v1/podcasts/episodes/{id}/transcript',
        {
            params: {
                path: {
                    id: podcastEpisode.id,
                },
            },
        },
        {
            // A 404 simply means the episode has no transcript — don't retry.
            retry: false,
        },
    )

    const segments = transcript.data?.segments ?? []
    const hasTimestamps = segments.some((segment) => segment.startMs != null)

    const activeSegmentIdx =
        hasTimestamps && currentTime !== undefined ? activeSegment(segments, currentTime * 1000) : undefined

    // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever another segment becomes active (the ref then points at it)
    useEffect(() => {
        if (autoScroll && activeSegmentRef.current) {
            activeSegmentRef.current.scrollIntoView({ block: 'nearest' })
        }
    }, [activeSegmentIdx, autoScroll])

    if (transcript.isLoading) {
        return null
    }

    if (transcript.isError || segments.length === 0) {
        return <p className={`text-muted-foreground ${className ?? ''}`}>{t('no-transcript-available')}</p>
    }

    return (
        <div className={className}>
            {hasTimestamps && (
                <label className="flex items-center gap-2 mb-4 text-sm text-muted-foreground cursor-pointer select-none">
                    <input
                        type="checkbox"
                        className="accent-primary"
                        checked={autoScroll}
                        onChange={(event) => setAutoScroll(event.target.checked)}
                    />
                    {t('transcript-auto-scroll')}
                </label>
            )}

            <ul className="space-y-2 text-sm md:text-base leading-7">
                {segments.map((segment) => {
                    const isActive = hasTimestamps && segment.idx === activeSegmentIdx
                    const content = (
                        <>
                            {segment.startMs != null && (
                                <span className="shrink-0 tabular-nums text-muted-foreground w-12 text-right">
                                    {formatTimestamp(segment.startMs)}
                                </span>
                            )}
                            <span className="break-words [overflow-wrap:anywhere]">
                                {segment.speaker && <b>{segment.speaker}: </b>}
                                {segment.text}
                            </span>
                        </>
                    )
                    return (
                        <li
                            key={segment.idx}
                            ref={isActive ? activeSegmentRef : undefined}
                            aria-current={isActive || undefined}
                            className={cn(
                                'rounded-sm px-1 -mx-1',
                                isActive ? 'bg-primary/10 text-foreground' : 'text-muted-foreground',
                            )}
                        >
                            {segment.startMs != null ? (
                                <button
                                    type="button"
                                    className="flex gap-3 w-full text-left cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                    onClick={async () => {
                                        if (segment.startMs == null) {
                                            return
                                        }
                                        await playEpisode(
                                            { podcastEpisode, podcastHistoryItem: null },
                                            { seconds: segment.startMs / 1000 },
                                        )
                                    }}
                                >
                                    {content}
                                </button>
                            ) : (
                                <div className="flex gap-3">{content}</div>
                            )}
                        </li>
                    )
                })}
            </ul>
        </div>
    )
}
