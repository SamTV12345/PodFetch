import { useQueryClient } from '@tanstack/react-query'
import { Fragment, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { components } from '../../schema'
import { useTimeline } from '../api/timeline'
import { EpisodeCard } from '../components/EpisodeCard'
import { Heading1 } from '../components/Heading1'
import { InfiniteScrollSentinel } from '../components/InfiniteScrollSentinel'
import { Switcher } from '../components/Switcher'
import { $api } from '../utils/http'
import { formatTime } from '../utils/Utilities'

type Filter = components['schemas']['Filter']

export const Timeline = () => {
    const filter = $api.useQuery('get', '/api/v1/podcasts/filter')
    const [notListened, setNotListened] = useState(false)
    const [notFavored, setFavored] = useState(false)
    const queryClient = useQueryClient()
    const timeline = useTimeline(
        {
            favoredOnly: filter.data?.only_favored ?? false,
            notListened,
            favoredEpisodes: notFavored,
        },
        {
            // The timeline request persists `favoredOnly` as the user's choice.
            // Sent before the saved filter has loaded it would always store
            // `false` and switch "Only favorite podcasts" off on every visit.
            enabled: filter.isSuccess,
        },
    )
    const items = useMemo(() => timeline.data?.pages.flatMap((page) => page.data) ?? [], [timeline.data])

    const { t } = useTranslation()

    return (
        <div>
            {/* Title and toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10">
                <Heading1>{t('timeline')}</Heading1>

                <div className="flex flex-row gap-5">
                    <div className="flex items-center gap-3">
                        <span className="text-xs ui-text-muted">{t('onlyFavored')}</span>

                        <Switcher
                            loading={filter.isLoading}
                            checked={filter.data?.only_favored}
                            onChange={() => {
                                queryClient.setQueryData(['get', '/api/v1/podcasts/filter'], (oldData: Filter) => ({
                                    ...oldData,
                                    only_favored: !oldData.only_favored,
                                }))
                            }}
                        />
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="text-xs ui-text-muted">{t('not-yet-played')}</span>

                        <Switcher checked={notListened} onChange={() => setNotListened(!notListened)} />
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="text-xs ui-text-muted">{t('onlyFavoredEpisodes')}</span>

                        <Switcher checked={notFavored} onChange={() => setFavored(!notFavored)} />
                    </div>
                </div>
            </div>

            <div
                // `isolate` + `z-0` give the grid its own stacking context so
                // the `-z-10` left line stays behind the date badges/cards
                // but doesn't fall behind <body>'s background (which made it
                // disappear entirely). `border-color` is bumped from the
                // muted token to the accent so the timeline rail is visible.
                className="relative isolate z-0 grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-8 gap-y-12 pl-6"
            >
                {items.map((e, index) => (
                    <Fragment key={`${e.podcast_episode.episode_id + index}Parent`}>
                        {
                            /* Section start */
                            index === 0 ||
                            formatTime(e.podcast_episode.date_of_recording) !==
                                formatTime(items[index - 1]?.podcast_episode.date_of_recording ?? '') ? (
                                <>
                                    {/* Date */}
                                    <span className="col-span-full ui-surface -mb-4 -ml-6 py-2">
                                        <span className="inline-block ui-bg-accent mr-4 outline outline-2 outline-offset-2 ui-outline-accent h-2 w-2 rounded-full"></span>
                                        <span className="text-xs ui-text-accent">
                                            {formatTime(e.podcast_episode.date_of_recording)}
                                        </span>
                                    </span>

                                    {/* Left rail. Positioned with `left-` rather than
                                `ml-` because absolute elements without a
                                directional offset use their static position
                                as the anchor, which is fragile inside a CSS
                                grid. */}
                                    <div className="absolute inset-y-0 left-[0.1875rem] w-px -z-10 bg-(--accent-color)"></div>
                                </>
                            ) : (
                                ''
                            )
                        }

                        <EpisodeCard
                            podcastHistory={e.history ?? undefined}
                            podcast={e.podcast}
                            podcastEpisode={e.podcast_episode}
                        />
                    </Fragment>
                ))}
            </div>
            <InfiniteScrollSentinel
                className="h-1 w-full"
                rootMargin="800px"
                onEnter={() => timeline.fetchNextPage()}
                disabled={!timeline.hasNextPage || timeline.isFetchingNextPage}
            />
        </div>
    )
}
