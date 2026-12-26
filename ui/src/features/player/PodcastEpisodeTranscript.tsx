import { type FC, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { $api } from '@/lib/http'
import { cn } from '@/lib/utils'
import type { components } from '../../../schema'
import useAudioPlayer from './AudioPlayerSlice'
import { markedAdOf, useMarkedAds } from './useMarkedAds'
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
    const ads = useMarkedAds(podcastEpisode.id)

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
            {hasTimestamps && !ads.marking && (
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
                        <input
                            type="checkbox"
                            className="accent-primary"
                            checked={autoScroll}
                            onChange={(event) => setAutoScroll(event.target.checked)}
                        />
                        {t('transcript-auto-scroll')}
                    </label>
                    {ads.allowed && (
                        <CustomButtonSecondary
                            onClick={() => {
                                // The list must hold still while lines are picked.
                                setAutoScroll(false)
                                ads.start()
                            }}
                        >
                            {t('mark-ad')}
                        </CustomButtonSecondary>
                    )}
                </div>
            )}
            {ads.marking && (
                <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 mb-4 rounded-lg border border-border bg-background p-3">
                    <p className="min-w-52 flex-1 text-sm text-foreground">{t('mark-ad-hint')}</p>
                    <div className="flex gap-3">
                        <CustomButtonSecondary onClick={ads.cancel}>{t('cancel')}</CustomButtonSecondary>
                        <CustomButtonPrimary
                            disabled={ads.selection === null}
                            loading={ads.isSaving}
                            onClick={() => ads.save(segments)}
                        >
                            {t('mark-ad-save')}
                        </CustomButtonPrimary>
                    </div>
                </div>
            )}

            <ul className="space-y-2 text-sm md:text-base leading-7">
                {segments.map((segment, index) => {
                    const isActive = hasTimestamps && segment.idx === activeSegmentIdx
                    const isPicked =
                        ads.selection !== null && segment.idx >= ads.selection.from && segment.idx <= ads.selection.to
                    const ad = markedAdOf(ads.segments, segment)
                    const previous = segments[index - 1]
                    const startsAd =
                        ad !== undefined && (!previous || markedAdOf(ads.segments, previous)?.uuid !== ad.uuid)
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
                                ad && 'rounded-none border-l-2 border-primary pl-2',
                                isPicked && 'bg-primary/20 text-foreground',
                            )}
                        >
                            {startsAd && (
                                <div className="flex items-center gap-3 text-sm">
                                    <b className="text-foreground">{t('marked-ad')}</b>
                                    {ads.allowed && ad.markedAdId && (
                                        <button
                                            type="button"
                                            className="cursor-pointer underline focus-visible:outline-2 focus-visible:outline-ring"
                                            disabled={ads.isUnmarking}
                                            onClick={() => ad.markedAdId && ads.unmark(ad.markedAdId)}
                                        >
                                            {t('unmark-ad')}
                                        </button>
                                    )}
                                </div>
                            )}
                            {segment.startMs != null ? (
                                <button
                                    type="button"
                                    className="flex gap-3 w-full text-left cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                    aria-pressed={ads.marking ? isPicked : undefined}
                                    disabled={ads.marking && segment.endMs == null}
                                    onClick={async () => {
                                        if (ads.marking) {
                                            ads.pick(segment.idx)
                                            return
                                        }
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
