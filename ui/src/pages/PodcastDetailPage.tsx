import { useQueryClient } from '@tanstack/react-query'
import { CheckCheck, RotateCcw, RotateCw, Rss } from 'lucide-react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'
import { useSnackbar } from '@/utils/toast'
import type { components } from '../../schema'
import { usePodcastEpisodes } from '../api/episodes'
import { updateCachedPodcast } from '../api/podcasts'
import { getKey } from '../api/queryKeys'
import { Chip } from '../components/Chip'
import { ConfirmModal } from '../components/ConfirmModal'
import { CustomButtonSecondary } from '../components/CustomButtonSecondary'
import { EditableHeading } from '../components/EditableHeading'
import { Heading2 } from '../components/Heading2'
import { IconButton } from '../components/IconButton'
import { InfiniteScrollSentinel } from '../components/InfiniteScrollSentinel'
import { Loading } from '../components/Loading'
import { PodcastDetailItem } from '../components/PodcastDetailItem'
import { PodcastEpisodeAlreadyPlayed } from '../components/PodcastEpisodeAlreadyPlayed'
import { PodcastInfoModal } from '../components/PodcastInfoModal'
import { PodcastSettingsModal } from '../components/PodcastSettingsModal'
import { SafeHtml } from '../components/SafeHtml'
import { Switcher } from '../components/Switcher'
import { ADMIN_ROLE } from '../models/constants'
import useAudioPlayer from '../store/AudioPlayerSlice'
import { $api } from '../utils/http'

export const PodcastDetailPage = () => {
    const setCurrentPodcast = useAudioPlayer((state) => state.setCurrentPodcast)
    const params = useParams()
    const [lineClamp, setLineClamp] = useState(true)
    const { t } = useTranslation()
    const [infoModalOpen, setInfoModalOpen] = useState(false)
    const [infoModalEpisode, setInfoModalEpisode] = useState<components['schemas']['PodcastEpisodeDto'] | undefined>(
        undefined,
    )
    const queryClient = useQueryClient()

    const [onlyUnplayed, setOnlyUnplayed] = useState<boolean>(false)
    const [markPlayedTarget, setMarkPlayedTarget] = useState<boolean | undefined>(undefined)
    const { enqueueSnackbar } = useSnackbar()
    const { data } = $api.useQuery('get', '/api/v1/users/{username}', {
        params: {
            path: {
                username: 'me',
            },
        },
    })

    const currentDetailedPodcastId = useMemo(() => {
        if (params?.id) {
            return params.id
        }
        return ''
    }, [params])

    const currentPodcast = $api.useQuery('get', '/api/v1/podcasts/{id}', {
        params: {
            path: {
                id: currentDetailedPodcastId,
            },
        },
    })
    const episodesQuery = usePodcastEpisodes(currentDetailedPodcastId, onlyUnplayed)
    const episodes = useMemo(() => episodesQuery.data?.pages.flat() ?? [], [episodesQuery.data])

    const refreshPodcastEpisodes = $api.useMutation('post', '/api/v1/podcasts/{id}/refresh')
    const togglePodcastActive = $api.useMutation('put', '/api/v1/podcasts/{id}/active')
    const setAllPlayed = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/played')

    const markAllEpisodes = async (played: boolean) => {
        setMarkPlayedTarget(undefined)
        try {
            const result = await setAllPlayed.mutateAsync({
                params: { path: { id: currentDetailedPodcastId } },
                body: { played },
            })
            await queryClient.invalidateQueries({ queryKey: getKey('/api/v1/podcasts/{id}/episodes') })
            enqueueSnackbar(
                t(played ? 'all-episodes-marked-played' : 'all-episodes-marked-unplayed', { count: result.changed }),
                { variant: 'success' },
            )
        } catch {
            // surfaced by middleware
        }
    }

    useEffect(() => {
        if (params.podcastid) {
            const element = document.getElementById(`episode_${params.podcastid}`)

            if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' })
            }
        }
    }, [onlyUnplayed])

    useEffect(() => {
        if (currentPodcast.data?.summary) {
            const summary = document.getElementById('summary')!

            summary.querySelectorAll('a').forEach((a) => {
                a.setAttribute('target', '_blank')
            })
        }
    }, [currentPodcast.data?.summary])

    const isOverflown = (element: string) => {
        const foundElement = document.getElementById(element)

        if (foundElement) {
            return (
                foundElement.scrollHeight > foundElement.clientHeight ||
                foundElement.scrollWidth > foundElement.clientWidth
            )
        }

        return false
    }

    useEffect(() => {
        if (params.podcastid) {
            const element = document.getElementById(`episode_${params.podcastid}`)

            if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' })
            }
        }
    }, [params])

    return (
        <Fragment key={'detail'}>
            <div className="max-w-4xl">
                <PodcastInfoModal open={infoModalOpen} onOpenChange={setInfoModalOpen} episode={infoModalEpisode} />
                <PodcastEpisodeAlreadyPlayed />

                {/* Header */}
                <div
                    className="
                    flex flex-col
                    xs:grid
                    xs:grid-cols-[auto_1fr_auto] xs:grid-rows-[auto_auto_auto]
                    gap-x-4 gap-y-2 lg:gap-x-8 lg:gap-y-1 items-center mb-8
                "
                >
                    {/* Thumbnail */}
                    {currentPodcast.data && (
                        <img
                            className="
                        order-4
                        xs:col-start-1 xs:col-end-2 row-start-3 row-end-4
                        lg:col-start-1 lg:col-end-2 lg:row-start-2 lg:row-end-4
                        w-full xs:w-24 md:w-32 lg:w-40 rounded-xl
                    "
                            src={currentPodcast.data.image_url}
                            alt=""
                        />
                    )}

                    {/* Title and refresh icon */}
                    <div
                        className="
                        order-2
                        col-start-1 col-end-4 row-start-2 row-end-3
                        sm:col-start-1 sm:col-end-3
                        lg:col-start-2 lg:col-end-3
                        self-start xs:self-end
                    "
                    >
                        {currentPodcast.data && (
                            <EditableHeading
                                podcastId={currentDetailedPodcastId}
                                initialText={currentPodcast.data.name}
                                allowedToEdit={data?.role === 'admin'}
                            ></EditableHeading>
                        )}

                        {currentPodcast.data && data?.role === ADMIN_ROLE && refreshPodcastEpisodes.isPending ? (
                            <Loading className="inline-block h-auto w-auto" />
                        ) : (
                            <IconButton
                                label={t('refresh-podcast-episodes')}
                                className="inline cursor-pointer align-middle ui-icon hover:ui-icon-hover"
                                onClick={() => {
                                    refreshPodcastEpisodes.mutate({
                                        params: {
                                            path: {
                                                id: params.id!,
                                            },
                                        },
                                    })
                                }}
                            >
                                <RotateCw size={20} aria-hidden="true" />
                            </IconButton>
                        )}
                        <span>
                            {currentPodcast.data && data?.role === ADMIN_ROLE && (
                                <PodcastSettingsModal podcast={currentPodcast.data} />
                            )}
                        </span>
                    </div>

                    {/* Metadata */}
                    <div
                        className="
                        order-3
                        col-start-2 col-end-4 row-start-3 row-end-4
                        sm:col-start-2 sm:col-end-3
                        self-start flex flex-col items-start gap-2
                    "
                    >
                        <span className="block ui-text-muted">{currentPodcast.data?.author}</span>

                        <div className="flex gap-2">
                            {currentPodcast.data?.keywords?.split(',').map((keyword, index) => (
                                <Chip key={`keyword${index}`} index={index}>
                                    {keyword}
                                </Chip>
                            ))}
                        </div>

                        <span className="grid grid-cols-2 md:grid-cols-3">
                            <a
                                className="flex gap-4"
                                rel="noopener noreferrer"
                                href={currentPodcast.data?.podfetch_feed}
                                target="_blank"
                            >
                                <Rss size={20} className="cursor-pointer ui-icon hover:ui-icon-hover" />
                                <span className="ui-text">PodFetch</span>
                            </a>

                            <button
                                type="button"
                                className="flex gap-4"
                                rel="noopener noreferrer"
                                onClick={() => window.open(currentPodcast.data?.rssfeed)}
                            >
                                <a
                                    className="cursor-pointer ui-icon hover:ui-icon-hover inline-flex"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    href={currentPodcast.data?.rssfeed}
                                >
                                    <Rss size={20} />
                                </a>
                                <span className="ui-text">{t('original-rss-feed')}</span>
                            </button>
                            <div className="flex gap-4 justify-end">
                                <Switcher checked={onlyUnplayed} onChange={setOnlyUnplayed} />
                                <span className=" ui-text mt-auto">{t('unplayed')}</span>
                            </div>
                        </span>
                    </div>

                    {/* Toggle */}
                    <div
                        className="
                        order-1
                        col-start-1 col-end-4 row-start-1 row-end-2
                        sm:col-start-3 sm:col-end-4 sm:row-start-2 sm:row-end-3
                        justify-self-end self-end sm:self-start
                        flex gap-3 items-center
                    "
                    >
                        <span className="text-xs ui-text-muted">{t('active')}</span>

                        <Switcher
                            checked={currentPodcast.data?.active}
                            onChange={() => {
                                togglePodcastActive
                                    .mutateAsync({
                                        params: {
                                            path: {
                                                id: params.id!,
                                            },
                                        },
                                    })
                                    .then(() => {
                                        if (currentPodcast.data) {
                                            setCurrentPodcast({
                                                ...currentPodcast.data,
                                                active: !currentPodcast.data.active,
                                            })
                                        }
                                        updateCachedPodcast(queryClient, currentDetailedPodcastId, (podcast) => ({
                                            ...podcast,
                                            active: !podcast.active,
                                        }))
                                    })
                            }}
                        />
                    </div>
                </div>

                {
                    /* Description */
                    currentPodcast.data?.summary && (
                        <div className="relative leading-[1.75] mb-8 text-sm ui-text">
                            <SafeHtml
                                id="summary"
                                className={lineClamp ? 'line-clamp-3' : ''}
                                html={currentPodcast.data.summary}
                            />
                            {(isOverflown('summary') || lineClamp) && (
                                <button
                                    type="button"
                                    aria-expanded={!lineClamp}
                                    aria-controls="summary"
                                    className="cursor-pointer underline ui-text-accent hover:ui-text-accent-hover"
                                    onClick={() => {
                                        setLineClamp(!lineClamp)
                                    }}
                                >
                                    {lineClamp ? t('show-more') : t('show-less')}
                                </button>
                            )}
                        </div>
                    )
                }

                {/* Episode list */}
                <div>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
                        <Heading2>{t('available-episodes')}</Heading2>
                        <div className="flex flex-wrap gap-2">
                            <CustomButtonSecondary
                                className="flex items-center gap-2 text-sm"
                                disabled={setAllPlayed.isPending}
                                onClick={() => setMarkPlayedTarget(true)}
                            >
                                <CheckCheck size={16} /> {t('mark-all-played')}
                            </CustomButtonSecondary>
                            <CustomButtonSecondary
                                className="flex items-center gap-2 text-sm"
                                disabled={setAllPlayed.isPending}
                                onClick={() => setMarkPlayedTarget(false)}
                            >
                                <RotateCcw size={16} /> {t('mark-all-unplayed')}
                            </CustomButtonSecondary>
                        </div>
                    </div>
                    <ConfirmModal
                        open={markPlayedTarget !== undefined}
                        onOpenChange={(open) => !open && setMarkPlayedTarget(undefined)}
                        headerText={t(markPlayedTarget === false ? 'mark-all-unplayed' : 'mark-all-played')}
                        bodyText={t(
                            markPlayedTarget === false ? 'mark-all-unplayed-confirm' : 'mark-all-played-confirm',
                            { name: currentPodcast.data?.name ?? '' },
                        )}
                        acceptText={t(markPlayedTarget === false ? 'mark-all-unplayed' : 'mark-all-played')}
                        rejectText={t('cancel')}
                        onAccept={() => markAllEpisodes(markPlayedTarget !== false)}
                    />

                    {episodes.map((episode, index) => (
                        <PodcastDetailItem
                            episode={episode}
                            currentEpisodes={episodes}
                            key={episode.podcastEpisode.id}
                            index={index}
                            onShowInfo={(ep) => {
                                setInfoModalEpisode(ep)
                                setInfoModalOpen(true)
                            }}
                        />
                    ))}
                    <InfiniteScrollSentinel
                        className="h-1 w-full"
                        rootMargin="800px"
                        onEnter={() => episodesQuery.fetchNextPage()}
                        disabled={!episodesQuery.hasNextPage || episodesQuery.isFetchingNextPage}
                    />
                </div>
            </div>
        </Fragment>
    )
}
