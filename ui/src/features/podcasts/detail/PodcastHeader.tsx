import { useQueryClient } from '@tanstack/react-query'
import { RotateCw, Rss } from 'lucide-react'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/Chip'
import { IconButton } from '@/components/IconButton'
import { Loading } from '@/components/Loading'
import { Switcher } from '@/components/Switcher'
import { useIsAdmin } from '@/features/auth/useCurrentUser'
import useAudioPlayer from '@/features/player/AudioPlayerSlice'
import { $api } from '@/lib/http'
import type { components } from '../../../../schema'
import { updateCachedPodcast } from '../api'
import { EditableHeading } from '../EditableHeading'
import { PodcastSettingsModal } from '../settings/PodcastSettingsModal'

type Podcast = components['schemas']['PodcastDto']

const FeedLink: FC<{ href: string; label: string }> = ({ href, label }) => (
    <a className="flex gap-4 items-center group" target="_blank" rel="noopener noreferrer" href={href}>
        <Rss size={20} aria-hidden="true" className="ui-icon group-hover:ui-icon-hover" />
        <span className="ui-text">{label}</span>
    </a>
)

type PodcastHeaderProps = {
    podcast: Podcast
    onlyUnplayed: boolean
    onOnlyUnplayedChange: (onlyUnplayed: boolean) => void
}

/** Cover, name, author, keywords, feed links, the active switch and the admin actions. */
export const PodcastHeader: FC<PodcastHeaderProps> = ({ podcast, onlyUnplayed, onOnlyUnplayedChange }) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const isAdmin = useIsAdmin()
    const setCurrentPodcast = useAudioPlayer((state) => state.setCurrentPodcast)
    const refresh = $api.useMutation('post', '/api/v1/podcasts/{id}/refresh')
    const toggleActive = $api.useMutation('put', '/api/v1/podcasts/{id}/active')
    const path = { params: { path: { id: podcast.id } } }

    const onToggleActive = async () => {
        await toggleActive.mutateAsync(path)
        setCurrentPodcast({ ...podcast, active: !podcast.active })
        updateCachedPodcast(queryClient, podcast.id, (cached) => ({ ...cached, active: !cached.active }))
    }

    return (
        <div
            className="
                flex flex-col
                xs:grid xs:grid-cols-[auto_1fr_auto] xs:grid-rows-[auto_auto_auto]
                gap-x-4 gap-y-2 lg:gap-x-8 lg:gap-y-1 items-center mb-8
            "
        >
            <img
                className="
                    order-4
                    xs:col-start-1 xs:col-end-2 row-start-3 row-end-4
                    lg:col-start-1 lg:col-end-2 lg:row-start-2 lg:row-end-4
                    w-full xs:w-24 md:w-32 lg:w-40 rounded-xl
                "
                src={podcast.image_url}
                alt=""
            />

            <div
                className="
                    order-2
                    col-start-1 col-end-4 row-start-2 row-end-3
                    sm:col-start-1 sm:col-end-3 lg:col-start-2 lg:col-end-3
                    self-start xs:self-end
                "
            >
                <EditableHeading podcastId={podcast.id} initialText={podcast.name} allowedToEdit={isAdmin} />
                {isAdmin && (
                    <>
                        {refresh.isPending ? (
                            <Loading className="inline-block h-auto w-auto" />
                        ) : (
                            <IconButton
                                label={t('refresh-podcast-episodes')}
                                className="inline cursor-pointer align-middle ui-icon hover:ui-icon-hover"
                                onClick={() => refresh.mutate(path)}
                            >
                                <RotateCw size={20} aria-hidden="true" />
                            </IconButton>
                        )}
                        <PodcastSettingsModal podcast={podcast} />
                    </>
                )}
            </div>

            <div
                className="
                    order-3
                    col-start-2 col-end-4 row-start-3 row-end-4 sm:col-start-2 sm:col-end-3
                    self-start flex flex-col items-start gap-2
                "
            >
                <span className="block ui-text-muted">{podcast.author}</span>

                <div className="flex gap-2">
                    {[...new Set(podcast.keywords?.split(','))].map((keyword, index) => (
                        <Chip key={keyword} index={index}>
                            {keyword}
                        </Chip>
                    ))}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 items-center">
                    <FeedLink href={podcast.podfetch_feed} label="PodFetch" />
                    <FeedLink href={podcast.rssfeed} label={t('original-rss-feed')} />
                    <div className="flex gap-4 justify-end items-center">
                        <Switcher id="only-unplayed" checked={onlyUnplayed} onChange={onOnlyUnplayedChange} />
                        <label className="ui-text" htmlFor="only-unplayed">
                            {t('unplayed')}
                        </label>
                    </div>
                </div>
            </div>

            <div
                className="
                    order-1
                    col-start-1 col-end-4 row-start-1 row-end-2
                    sm:col-start-3 sm:col-end-4 sm:row-start-2 sm:row-end-3
                    justify-self-end self-end sm:self-start
                    flex gap-3 items-center
                "
            >
                <label className="text-xs ui-text-muted" htmlFor="podcast-active">
                    {t('active')}
                </label>
                <Switcher id="podcast-active" checked={podcast.active} onChange={onToggleActive} />
            </div>
        </div>
    )
}
