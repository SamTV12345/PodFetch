import { Check, CirclePlay, CloudDownload, Heart } from 'lucide-react'
import { type FC, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '@/components/IconButton'
import { SafeHtml } from '@/components/SafeHtml'
import { PLAYED_THRESHOLD, playedFraction } from '@/features/player/playback'
import { usePlayback } from '@/features/player/usePlayback'
import { getConfigFromHtmlFile } from '@/lib/config'
import { formatTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { EpisodeDto, EpisodeWithHistory } from '../api'
import { TranscriptButton } from './TranscriptButton'
import { useEpisodeActions } from './useEpisodeActions'

const transcriptionEnabled = getConfigFromHtmlFile()?.transcriptionEnabled ?? false

const ignore = () => {
    // reported by the HTTP middleware
}

type EpisodeRowProps = {
    episode: EpisodeWithHistory
    /** The list the row is in; playing an episode queues the rest of it. */
    list: EpisodeWithHistory[]
    index: number
    onShowInfo?: (episode: EpisodeDto) => void
    /** The episode a link pointed to: scrolled into view. */
    highlighted?: boolean
}

/** One episode in a list: cover, date, progress, actions, title, description and play. */
export const EpisodeRow: FC<EpisodeRowProps> = ({ episode, list, index, onShowInfo, highlighted = false }) => {
    const { t } = useTranslation()
    const { downloadToServer, markAsPlayed, toggleFavorite } = useEpisodeActions(episode)
    const { playList } = usePlayback()
    const { podcastEpisode, podcastHistoryItem } = episode
    const played = playedFraction(podcastEpisode, podcastHistoryItem)
    const finished = podcastEpisode.total_time > 0 && played >= PLAYED_THRESHOLD
    const showInfo = () => onShowInfo?.(podcastEpisode)
    const rowRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (highlighted) {
            rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
    }, [highlighted])

    return (
        <div
            ref={rowRef}
            id={`episode_${podcastEpisode.id}`}
            className="
                grid grid-cols-[1fr_auto] grid-rows-[auto_auto_auto] xs:grid-cols-[auto_1fr_auto]
                gap-x-4 gap-y-0 xs:gap-y-2 items-center group mb-12
            "
        >
            <img
                src={podcastEpisode.local_image_url}
                alt=""
                className="
                    hidden xs:block col-start-1 col-end-2 row-start-1 row-end-4
                    self-center rounded-lg w-32 transition-shadow group-hover:shadow-lifted
                "
            />

            <div
                className="
                    col-start-1 col-end-3 row-start-1 row-end-2 xs:col-start-2 xs:col-end-3
                    self-center grid grid-cols-[7rem_1fr_3fr] gap-x-4 items-center
                "
            >
                <span className="text-sm text-muted-foreground">{formatTime(podcastEpisode.date_of_recording)}</span>
                <span className="text-sm text-muted-foreground">
                    {podcastHistoryItem
                        ? t('podcast-episode-played', { percentage: `${Math.round(played * 100)}%` })
                        : t('not-yet-played')}
                </span>

                <span className="flex gap-5">
                    <IconButton
                        label={t('download-to-server')}
                        disabled={podcastEpisode.status}
                        className="text-muted-foreground hover:text-foreground disabled:opacity-100 disabled:cursor-auto"
                        onClick={() => downloadToServer().catch(ignore)}
                    >
                        <CloudDownload
                            size={20}
                            fill={podcastEpisode.status ? 'currentColor' : 'transparent'}
                            aria-hidden="true"
                        />
                    </IconButton>
                    <IconButton
                        label={t('mark-as-played')}
                        className="text-muted-foreground hover:text-foreground active:scale-95"
                        onClick={markAsPlayed}
                    >
                        <Check size={20} aria-hidden="true" />
                    </IconButton>
                    {transcriptionEnabled && podcastEpisode.status && (
                        <TranscriptButton episodeId={podcastEpisode.id} />
                    )}
                    <IconButton
                        label={t(podcastEpisode.favored ? 'remove-from-favorites' : 'add-to-favorites')}
                        aria-pressed={!!podcastEpisode.favored}
                        className="text-foreground"
                        onClick={() => toggleFavorite().catch(ignore)}
                    >
                        <Heart
                            size={20}
                            fill={podcastEpisode.favored ? 'currentColor' : 'transparent'}
                            aria-hidden="true"
                        />
                    </IconButton>
                </span>
            </div>

            <button
                type="button"
                className="
                    col-start-1 col-end-2 row-start-2 row-end-3 xs:col-start-2 xs:col-end-3
                    text-left cursor-pointer font-bold leading-tight text-foreground transition-color group-hover:text-muted-foreground
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded-sm
                "
                onClick={showInfo}
            >
                {podcastEpisode.name}
            </button>

            <SafeHtml
                className="
                    line-clamp-3 col-start-1 col-end-3 row-start-3 row-end-4 xs:col-start-2 xs:col-end-3
                    leading-[1.75] text-sm text-foreground transition-color group-hover:text-muted-foreground cursor-pointer
                "
                onClick={showInfo}
                html={podcastEpisode.description}
            />

            <IconButton
                label={t('play')}
                className={cn(
                    'col-start-2 col-end-3 row-start-2 row-end-3 xs:col-start-3 xs:col-end-4 xs:row-start-1 xs:row-end-4',
                    'self-center text-foreground hover:text-muted-foreground active:scale-90',
                    finished && 'text-muted-foreground',
                )}
                onClick={() => void playList(list, index)}
            >
                <CirclePlay size={48} strokeWidth={1.5} aria-hidden="true" />
            </IconButton>
        </div>
    )
}
