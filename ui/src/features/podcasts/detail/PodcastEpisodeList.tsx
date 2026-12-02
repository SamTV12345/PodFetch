import { useQueryClient } from '@tanstack/react-query'
import { CheckCheck, RotateCcw } from 'lucide-react'
import { type FC, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { Heading2 } from '@/components/Heading2'
import { InfiniteScrollSentinel } from '@/components/InfiniteScrollSentinel'
import { usePodcastEpisodes } from '@/features/episodes/api'
import { EpisodeRow } from '@/features/episodes/episode-row/EpisodeRow'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../../schema'
import { PodcastInfoModal } from '../PodcastInfoModal'

type Episode = components['schemas']['PodcastEpisodeDto']

type PodcastEpisodeListProps = {
    podcast: components['schemas']['PodcastDto']
    onlyUnplayed: boolean
    /** An episode to scroll to once it is loaded (deep link). */
    linkedEpisodeId?: string
}

/** The podcast's episodes, loaded page by page, with "mark all as (un)played". */
export const PodcastEpisodeList: FC<PodcastEpisodeListProps> = ({ podcast, onlyUnplayed, linkedEpisodeId }) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const [infoEpisode, setInfoEpisode] = useState<Episode>()
    const [markAllAs, setMarkAllAs] = useState<'played' | 'unplayed'>()
    const setAllPlayed = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/played')

    const episodesQuery = usePodcastEpisodes(podcast.id, onlyUnplayed)
    const episodes = episodesQuery.data?.pages.flat() ?? []

    const linkedEpisodeLoaded = episodes.some((episode) => episode.podcastEpisode.id === linkedEpisodeId)
    useEffect(() => {
        if (linkedEpisodeId && linkedEpisodeLoaded) {
            document
                .getElementById(`episode_${linkedEpisodeId}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
    }, [linkedEpisodeId, linkedEpisodeLoaded])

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

            <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
                <Heading2>{t('available-episodes')}</Heading2>
                <div className="flex flex-wrap gap-2">
                    <CustomButtonSecondary
                        className="flex items-center gap-2 text-sm"
                        disabled={setAllPlayed.isPending}
                        onClick={() => setMarkAllAs('played')}
                    >
                        <CheckCheck size={16} aria-hidden="true" /> {t('mark-all-played')}
                    </CustomButtonSecondary>
                    <CustomButtonSecondary
                        className="flex items-center gap-2 text-sm"
                        disabled={setAllPlayed.isPending}
                        onClick={() => setMarkAllAs('unplayed')}
                    >
                        <RotateCcw size={16} aria-hidden="true" /> {t('mark-all-unplayed')}
                    </CustomButtonSecondary>
                </div>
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

            {episodes.map((episode, index) => (
                <EpisodeRow
                    key={episode.podcastEpisode.id}
                    episode={episode}
                    list={episodes}
                    index={index}
                    onShowInfo={setInfoEpisode}
                />
            ))}
            <InfiniteScrollSentinel
                className="h-1 w-full"
                rootMargin="800px"
                onEnter={() => episodesQuery.fetchNextPage()}
                disabled={!episodesQuery.hasNextPage || episodesQuery.isFetchingNextPage}
            />
        </div>
    )
}
