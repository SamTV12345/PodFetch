import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Heading1 } from '@/components/Heading1'
import { InfiniteScrollSentinel } from '@/components/InfiniteScrollSentinel'
import { Loading } from '@/components/Loading'
import { Switcher } from '@/components/Switcher'
import { type SavedFilter, useRememberFilter, useSavedFilter } from '@/features/podcasts/savedFilter'
import { formatTime } from '@/lib/time'
import { EpisodeCard } from './EpisodeCard'
import { useTimeline } from './timeline'

/** The timeline once the saved filter is known: it starts from the saved "favorites only". */
const TimelineContent = ({ saved }: { saved: SavedFilter }) => {
    const { t } = useTranslation()
    const rememberFilter = useRememberFilter()
    const [favoredOnly, setFavoredOnly] = useState(saved.only_favored)
    const [notListened, setNotListened] = useState(false)
    const [favoredEpisodes, setFavoredEpisodes] = useState(false)
    // The request saves `favoredOnly` as the user's choice.
    const timeline = useTimeline({ favoredOnly, notListened, favoredEpisodes })
    const items = timeline.data?.pages.flatMap((page) => page.data) ?? []

    const toggles = [
        {
            label: t('onlyFavored'),
            checked: favoredOnly,
            onChange: (checked: boolean) => {
                setFavoredOnly(checked)
                rememberFilter({ only_favored: checked })
            },
        },
        { label: t('not-yet-played'), checked: notListened, onChange: setNotListened },
        { label: t('onlyFavoredEpisodes'), checked: favoredEpisodes, onChange: setFavoredEpisodes },
    ]

    return (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10">
                <Heading1>{t('timeline')}</Heading1>
                <div className="flex flex-row gap-5">
                    {toggles.map((toggle) => (
                        <div key={toggle.label} className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground">{toggle.label}</span>
                            <Switcher aria-label={toggle.label} checked={toggle.checked} onChange={toggle.onChange} />
                        </div>
                    ))}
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
                    <Fragment key={e.podcast_episode.episode_id}>
                        {
                            /* Section start */
                            index === 0 ||
                            formatTime(e.podcast_episode.date_of_recording) !==
                                formatTime(items[index - 1]?.podcast_episode.date_of_recording ?? '') ? (
                                <>
                                    {/* Date */}
                                    <span className="col-span-full bg-background -mb-4 -ml-6 py-2">
                                        <span className="inline-block bg-foreground mr-4 outline outline-2 outline-offset-2 outline-foreground h-2 w-2 rounded-full"></span>
                                        <span className="text-xs text-foreground">
                                            {formatTime(e.podcast_episode.date_of_recording)}
                                        </span>
                                    </span>

                                    {/* Left rail. Positioned with `left-` rather than
                                `ml-` because absolute elements without a
                                directional offset use their static position
                                as the anchor, which is fragile inside a CSS
                                grid. */}
                                    <div className="absolute inset-y-0 left-[0.1875rem] w-px -z-10 bg-foreground"></div>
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

export const Timeline = () => {
    const saved = useSavedFilter()
    return saved.data ? <TimelineContent saved={saved.data} /> : <Loading />
}
