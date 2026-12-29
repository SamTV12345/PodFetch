import { Check, CloudDownload, Heart, Pause, Play, Video } from 'lucide-react'
import { type FC, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '@/components/IconButton'
import { PLAYED_THRESHOLD, playedFraction } from '@/features/player/playback'
import { useCurrentEpisodeId } from '@/features/player/queue'
import { usePlayback } from '@/features/player/usePlayback'
import { usePlayerControls } from '@/features/player/usePlayerControls'
import { getConfigFromHtmlFile } from '@/lib/config'
import { formatTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { EpisodeDto, EpisodeWithHistory } from '../api'
import { TranscriptButton } from './TranscriptButton'
import { useEpisodeActions } from './useEpisodeActions'

const isTranscriptionEnabled = () => getConfigFromHtmlFile()?.transcriptionEnabled ?? false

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
    /** For lists that mix podcasts. */
    showCover?: boolean
}

/** One episode in a list: play, title, date and progress, state and actions. */
export const EpisodeRow: FC<EpisodeRowProps> = ({
    episode,
    list,
    index,
    onShowInfo,
    highlighted = false,
    showCover = false,
}) => {
    const { t } = useTranslation()
    const { downloadToServer, setPlayed, toggleFavorite } = useEpisodeActions(episode)
    const { playList } = usePlayback()
    const controls = usePlayerControls()
    const { podcastEpisode, podcastHistoryItem } = episode
    const isCurrent = useCurrentEpisodeId() === podcastEpisode.episode_id
    const isPlaying = isCurrent && controls.isPlaying
    const played = playedFraction(podcastEpisode, podcastHistoryItem)
    const finished = podcastEpisode.total_time > 0 && played >= PLAYED_THRESHOLD
    const minutes = Math.round(podcastEpisode.total_time / 60)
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
            className={cn(
                'flex items-center gap-4 border-b border-border px-4 py-3.5 transition-colors last:border-b-0 hover:bg-accent/40 sm:px-4.5',
                (highlighted || isCurrent) && 'bg-primary/10 hover:bg-primary/10',
            )}
        >
            <IconButton
                label={t(isPlaying ? 'pause' : 'play')}
                className={cn(
                    'grid h-11 w-11 flex-none place-items-center rounded-full border transition-colors active:scale-95',
                    isPlaying
                        ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                        : 'border-input bg-card text-foreground hover:border-primary hover:text-primary',
                    finished && !isPlaying && 'text-muted-foreground',
                )}
                onClick={() => (isCurrent ? controls.togglePlay() : void playList(list, index))}
            >
                {isPlaying ? (
                    <Pause size={16} fill="currentColor" aria-hidden="true" />
                ) : (
                    <Play size={16} fill="currentColor" className="translate-x-px" aria-hidden="true" />
                )}
            </IconButton>

            {showCover && (
                <img
                    src={podcastEpisode.local_image_url}
                    alt=""
                    className="hidden h-12 w-12 flex-none rounded-lg object-cover sm:block"
                />
            )}

            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <button
                    type="button"
                    className="truncate rounded-sm text-left text-sm font-semibold text-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    onClick={() => onShowInfo?.(podcastEpisode)}
                >
                    {podcastEpisode.name}
                </button>
                <span className="text-xs text-muted-foreground">
                    {[
                        formatTime(podcastEpisode.date_of_recording),
                        minutes > 0 ? t('minutes-short', { count: minutes }) : undefined,
                        podcastHistoryItem
                            ? t('podcast-episode-played', { percentage: `${Math.round(played * 100)}%` })
                            : t('not-yet-played'),
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
                {podcastHistoryItem && played > 0 && !finished && (
                    <span className="block h-1 w-35 max-w-full rounded-full bg-border">
                        <span className="block h-1 rounded-full bg-primary" style={{ width: `${played * 100}%` }} />
                    </span>
                )}
            </div>

            {podcastEpisode.is_video && (
                <span className="flex flex-none items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    <Video size={12} aria-hidden="true" />
                    <span className="hidden md:inline">{t('video')}</span>
                    <span className="sr-only md:hidden">{t('video')}</span>
                </span>
            )}
            {podcastEpisode.status && (
                <span className="hidden rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground md:inline">
                    {t('downloaded')}
                </span>
            )}

            <span className="flex flex-none items-center gap-1">
                {!podcastEpisode.status && (
                    <IconButton
                        label={t('download-to-server')}
                        className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                        onClick={() => downloadToServer().catch(ignore)}
                    >
                        <CloudDownload size={18} aria-hidden="true" />
                    </IconButton>
                )}
                {isTranscriptionEnabled() && podcastEpisode.status && (
                    <TranscriptButton episodeId={podcastEpisode.id} />
                )}
                <IconButton
                    label={t(finished ? 'mark-as-unplayed' : 'mark-as-played')}
                    aria-pressed={finished}
                    className={cn(
                        'grid h-9 w-9 place-items-center rounded-lg hover:bg-accent active:scale-95',
                        finished ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                    )}
                    onClick={() => setPlayed(!finished).catch(ignore)}
                >
                    <Check size={18} aria-hidden="true" />
                </IconButton>
                <IconButton
                    label={t(podcastEpisode.favored ? 'remove-from-favorites' : 'add-to-favorites')}
                    aria-pressed={!!podcastEpisode.favored}
                    className={cn(
                        'grid h-9 w-9 place-items-center rounded-lg hover:bg-accent',
                        podcastEpisode.favored ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                    )}
                    onClick={() => toggleFavorite().catch(ignore)}
                >
                    <Heart
                        size={18}
                        fill={podcastEpisode.favored ? 'currentColor' : 'transparent'}
                        aria-hidden="true"
                    />
                </IconButton>
            </span>
        </div>
    )
}
