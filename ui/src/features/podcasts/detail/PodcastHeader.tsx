import { useQueryClient } from '@tanstack/react-query'
import { Play, RotateCw } from 'lucide-react'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { Switcher } from '@/components/Switcher'
import { useIsAdmin } from '@/features/auth/useCurrentUser'
import { type EpisodeFilter, usePodcastEpisodes } from '@/features/episodes/api'
import { usePlayback } from '@/features/player/usePlayback'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import { cn } from '@/lib/utils'
import type { components } from '../../../../schema'
import { updateCachedPodcast } from '../api'
import { EditableHeading } from '../EditableHeading'
import { PodcastSettingsModal } from '../settings/PodcastSettingsModal'
import { PodcastSummary } from './PodcastSummary'

type Podcast = components['schemas']['PodcastDto']

type PodcastHeaderProps = {
    podcast: Podcast
    filter: EpisodeFilter
}

/** "Author · keyword · keyword", each once. */
const metaLine = (podcast: Podcast) =>
    [podcast.author, ...new Set(podcast.keywords?.split(',').map((keyword) => keyword.trim()))]
        .filter(Boolean)
        .slice(0, 4)
        .join(' · ')

/** Cover, name, description and what can be done with the podcast as a whole. */
export const PodcastHeader: FC<PodcastHeaderProps> = ({ podcast, filter }) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const isAdmin = useIsAdmin()
    const { playList } = usePlayback()
    const episodes = usePodcastEpisodes(podcast.id, filter).data?.pages.flat() ?? []
    const refresh = $api.useMutation('post', '/api/v1/podcasts/{id}/refresh')
    const toggleActive = $api.useMutation('put', '/api/v1/podcasts/{id}/active')
    const path = { params: { path: { id: podcast.id } } }

    const onToggleActive = async () => {
        await toggleActive.mutateAsync(path)
        updateCachedPodcast(queryClient, podcast.id, (cached) => ({ ...cached, active: !cached.active }))
    }

    const copyFeed = async () => {
        await navigator.clipboard.writeText(podcast.podfetch_feed)
        enqueueSnackbar(t('rss-link-copied'), { variant: 'success' })
    }

    return (
        <section className="mb-7 flex flex-wrap items-start gap-7">
            <img
                className="h-32 w-32 flex-none rounded-xl bg-muted object-cover sm:h-42 sm:w-42"
                src={podcast.image_url}
                alt=""
            />

            <div className="flex min-w-70 flex-1 flex-col gap-2.5">
                <span className="text-[0.8125rem] text-muted-foreground">
                    {metaLine(podcast) && `${metaLine(podcast)} · `}
                    <a
                        className="underline underline-offset-2 hover:text-foreground"
                        target="_blank"
                        rel="noopener noreferrer"
                        href={podcast.rssfeed}
                    >
                        {t('original-rss-feed')}
                    </a>
                </span>
                <EditableHeading podcastId={podcast.id} initialText={podcast.name} allowedToEdit={isAdmin} />
                {podcast.summary && <PodcastSummary html={podcast.summary} />}

                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                    <CustomButtonPrimary disabled={episodes.length === 0} onClick={() => void playList(episodes, 0)}>
                        <Play size={14} fill="currentColor" aria-hidden="true" />
                        {t('play-latest')}
                    </CustomButtonPrimary>
                    <CustomButtonSecondary onClick={() => void copyFeed().catch(() => {})}>
                        {t('copy-rss-link')}
                    </CustomButtonSecondary>
                    <span className="flex h-10 items-center gap-2 px-3 text-sm text-foreground">
                        <Switcher id="podcast-active" checked={podcast.active} onChange={onToggleActive} />
                        <label htmlFor="podcast-active">{t('podcast-auto-update')}</label>
                    </span>
                    {isAdmin && (
                        <>
                            <button
                                type="button"
                                aria-label={t('refresh-podcast-episodes')}
                                title={t('refresh-podcast-episodes')}
                                disabled={refresh.isPending}
                                onClick={() => refresh.mutate(path)}
                                className="grid h-10 w-10 place-items-center rounded-lg border border-input bg-card text-foreground transition-colors hover:bg-accent disabled:opacity-60"
                            >
                                <RotateCw
                                    size={16}
                                    className={cn(refresh.isPending && 'animate-spin')}
                                    aria-hidden="true"
                                />
                            </button>
                            <PodcastSettingsModal podcast={podcast} />
                        </>
                    )}
                </div>
            </div>
        </section>
    )
}
