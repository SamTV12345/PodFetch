import { useTranslation } from 'react-i18next'
import { Artwork } from '@/components/Artwork'
import { usePlayback } from '@/features/player/usePlayback'
import type { components } from '../../../schema'
import { listenedFraction, minutesLeft } from './progress'

type ContinueCardProps = {
    podcast: components['schemas']['PodcastDto']
    podcastEpisode: components['schemas']['PodcastEpisodeDto']
    history: components['schemas']['EpisodeDto']
}

/** An episode the listener started: picks up where they left off. */
export const ContinueCard = ({ podcast, podcastEpisode, history }: ContinueCardProps) => {
    const { t } = useTranslation()
    const { playEpisode } = usePlayback()
    const percent = Math.round(listenedFraction(history) * 100)

    return (
        <button
            type="button"
            onClick={() => void playEpisode({ podcastEpisode, podcastHistoryItem: history })}
            className="flex w-full min-w-0 items-center gap-3.5 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
            <Artwork
                sources={[podcastEpisode.local_image_url, podcast.image_url]}
                className="h-16 w-16 flex-none rounded-lg bg-muted object-cover"
            />
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                    {podcastEpisode.name}
                </span>
                <span className="truncate text-xs text-muted-foreground">{podcast.name}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span
                        className="h-1 flex-1 rounded-full bg-border"
                        role="progressbar"
                        aria-label={t('listening-progress')}
                        aria-valuenow={percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                    >
                        <span className="block h-1 rounded-full bg-primary" style={{ width: `${percent}%` }} />
                    </span>
                    {t('minutes-left', { count: minutesLeft(history) })}
                </span>
            </span>
        </button>
    )
}
