import { CirclePlay, Video } from 'lucide-react'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { Artwork } from '@/components/Artwork'
import { usePlayback } from '@/features/player/usePlayback'
import type { components } from '../../../schema'
import { listenedFraction } from './progress'

type EpisodeCardProps = {
    podcast: components['schemas']['PodcastDto']
    podcastEpisode: components['schemas']['PodcastEpisodeDto']
    podcastHistory?: components['schemas']['EpisodeDto'] | null
}

/** Cover, title and podcast of an episode; plays it on click. */
export const EpisodeCard: FC<EpisodeCardProps> = ({ podcast, podcastEpisode, podcastHistory }) => {
    const { t } = useTranslation()
    const { playEpisode } = usePlayback()
    const percent = listenedFraction(podcastHistory) * 100
    const minutes = Math.round(podcastEpisode.total_time / 60)

    return (
        <button
            type="button"
            className="group flex w-full cursor-pointer flex-col gap-2 text-left rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            onClick={(e) => {
                e.stopPropagation()
                void playEpisode({ podcastEpisode, podcastHistoryItem: podcastHistory })
            }}
        >
            <span className="relative block aspect-square w-full overflow-hidden rounded-xl bg-muted">
                <Artwork
                    sources={[podcastEpisode.local_image_url, podcast.image_url]}
                    className="h-full w-full object-cover"
                />
                {podcastEpisode.is_video && (
                    <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[0.6875rem] font-medium text-white">
                        <Video size={12} aria-hidden="true" />
                        {t('video')}
                    </span>
                )}
                <span className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                    <CirclePlay
                        size={56}
                        strokeWidth={1.5}
                        className="text-white group-active:scale-90"
                        aria-hidden="true"
                    />
                </span>
                {percent > 0 && (
                    <span className="absolute inset-x-0 bottom-0 bg-border">
                        <span className="block h-1 bg-primary" style={{ width: `${percent}%` }} />
                    </span>
                )}
            </span>
            <span className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                {podcastEpisode.name}
            </span>
            <span className="truncate text-xs text-muted-foreground">
                {minutes > 0 ? `${podcast.name} · ${t('minutes-short', { count: minutes })}` : podcast.name}
            </span>
        </button>
    )
}
