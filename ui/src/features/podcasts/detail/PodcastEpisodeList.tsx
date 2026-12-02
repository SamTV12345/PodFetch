import { useQueryClient } from '@tanstack/react-query'
import { CheckCheck, Ellipsis, RotateCcw } from 'lucide-react'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomDropdownMenu } from '@/components/CustomDropdownMenu'
import { Heading2 } from '@/components/Heading2'
import { InfiniteScrollSentinel } from '@/components/InfiniteScrollSentinel'
import { SegmentedControl } from '@/components/SegmentedControl'
import { type EpisodeFilter, usePodcastEpisodes } from '@/features/episodes/api'
import { EpisodeRow } from '@/features/episodes/episode-row/EpisodeRow'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../../schema'
import { PodcastInfoModal } from '../PodcastInfoModal'

type Episode = components['schemas']['PodcastEpisodeDto']

type PodcastEpisodeListProps = {
    podcast: components['schemas']['PodcastDto']
    filter: EpisodeFilter
    onFilterChange: (filter: EpisodeFilter) => void
    /** An episode to scroll to once it is loaded (deep link). */
    linkedEpisodeId?: string
}

/** The podcast's episodes, loaded page by page, with "mark all as (un)played". */
export const PodcastEpisodeList: FC<PodcastEpisodeListProps> = ({
    podcast,
    filter,
    onFilterChange,
    linkedEpisodeId,
}) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const [infoEpisode, setInfoEpisode] = useState<Episode>()
    const [markAllAs, setMarkAllAs] = useState<'played' | 'unplayed'>()
    const setAllPlayed = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/played')

    const episodesQuery = usePodcastEpisodes(podcast.id, filter)
    const episodes = episodesQuery.data?.pages.flat() ?? []

    const markAll = async (played: boolean) => {
        setMarkAllAs(undefined)
        const result = await setAllPlayed.mutateAsync({ params: { path: { id: podcast.id } }, body: { played } })
        await queryClient.invalidateQueries({ queryKey: getKey('/api/v1/podcasts/{id}/episodes') })
        enqueueSnackbar(
            t(played ? 'all-episodes-marked-played' : 'all-episodes-marked-unplayed', { count: result.changed }),
            { variant: 'success' },
        )
    }

    const actionKey = markAllAs === 'unplayed' ? 'mark-all-unplayed' : 'mark-all-played'

    return (
        <div>
            <PodcastInfoModal
                open={infoEpisode !== undefined}
                onOpenChange={(open) => !open && setInfoEpisode(undefined)}
                episode={infoEpisode}
            />

            <div className="mb-3 flex flex-wrap items-center gap-3">
                <Heading2>{t('episodes')}</Heading2>
                <div className="grow" />
                <SegmentedControl
                    label={t('filter-episodes')}
                    value={filter}
                    onChange={onFilterChange}
                    options={[
                        { value: 'all', label: t('all') },
                        { value: 'unplayed', label: t('unplayed') },
                        { value: 'downloaded', label: t('downloaded') },
                    ]}
                />
                <CustomDropdownMenu
                    label={t('more-actions')}
                    menuItems={[
                        {
                            icon: <CheckCheck size={16} aria-hidden="true" />,
                            translationKey: 'mark-all-played',
                            onClick: () => setMarkAllAs('played'),
                        },
                        {
                            icon: <RotateCcw size={16} aria-hidden="true" />,
                            translationKey: 'mark-all-unplayed',
                            onClick: () => setMarkAllAs('unplayed'),
                        },
                    ]}
                    trigger={
                        <span className="grid h-10 w-10 place-items-center rounded-lg border border-input bg-card text-foreground transition-colors hover:bg-accent">
                            <Ellipsis size={16} aria-hidden="true" />
                        </span>
                    }
                />
            </div>

            <ConfirmModal
                open={markAllAs !== undefined}
                onOpenChange={(open) => !open && setMarkAllAs(undefined)}
                headerText={t(actionKey)}
                bodyText={t(`${actionKey}-confirm`, { name: podcast.name })}
                acceptText={t(actionKey)}
                rejectText={t('cancel')}
                onAccept={() =>
                    markAll(markAllAs !== 'unplayed').catch(() => {
                        // reported by the HTTP middleware
                    })
                }
            />

            <div className="overflow-hidden rounded-xl border border-border bg-card">
                {episodes.map((episode, index) => (
                    <EpisodeRow
                        key={episode.podcastEpisode.id}
                        episode={episode}
                        list={episodes}
                        index={index}
                        onShowInfo={setInfoEpisode}
                        highlighted={episode.podcastEpisode.id === linkedEpisodeId}
                    />
                ))}
            </div>
            <InfiniteScrollSentinel
                className="h-1 w-full"
                rootMargin="800px"
                onEnter={() => episodesQuery.fetchNextPage()}
                disabled={!episodesQuery.hasNextPage || episodesQuery.isFetchingNextPage}
            />
        </div>
    )
}
