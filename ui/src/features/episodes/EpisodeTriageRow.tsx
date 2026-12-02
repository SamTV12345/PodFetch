import { Archive, CirclePlay, ListPlus, X } from 'lucide-react'
import { type FC, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '@/components/IconButton'
import { SafeHtml } from '@/components/SafeHtml'
import { usePlayback } from '@/features/player/usePlayback'
import { formatTime } from '@/lib/time'
import type { components } from '../../../schema'

type EpisodeTriageRowProps = {
    item: components['schemas']['PodcastEpisodeWithHistory']
    /** Add the episode to the waiting list (inbox view). Downloads it first if needed. */
    onQueue?: () => void
    /** Dismiss the episode / remove it from the list. */
    onDismiss?: () => void
    /** Move the episode to the archive (waiting list view). */
    onArchive?: () => void
}

const ICON_SIZE = 20

export const EpisodeTriageRow: FC<EpisodeTriageRowProps> = ({ item, onQueue, onDismiss, onArchive }) => {
    const { t } = useTranslation()
    const episode = item.podcastEpisode
    const history = item.podcastHistoryItem
    const { playEpisode } = usePlayback()

    const playPercentage = useMemo(() => {
        return history?.total ? ((history.position ?? 0) * 100) / history.total : 0
    }, [history])

    const play = async () => {
        // Finished episodes start over right away: triage is about listening, not asking.
        await playEpisode(item, 'resume-or-restart')
    }

    return (
        <div className="flex items-start gap-4 group mb-6 border-b border-border pb-6 last:border-b-0">
            {/* Thumbnail */}
            <img
                src={episode.local_image_url}
                alt={episode.name}
                className="hidden xs:block shrink-0 rounded-lg w-16 h-16 object-cover"
            />

            {/* Main content — `min-w-0` lets long titles/descriptions wrap and
                truncate instead of forcing the row wider than the viewport. */}
            <div className="flex-1 min-w-0">
                <span className="block text-xs text-muted-foreground mb-1">
                    {formatTime(episode.date_of_recording)}
                </span>
                <span className="block font-bold leading-tight text-foreground break-words group-hover:text-muted-foreground">
                    {episode.name}
                </span>
                <SafeHtml
                    className="mt-1 line-clamp-2 overflow-hidden text-sm text-muted-foreground break-words"
                    html={episode.description}
                />
                {history?.total && history.position ? (
                    <div className="mt-2 max-w-md bg-foreground h-1 rounded-full overflow-hidden">
                        <div className="bg-primary h-1 rounded-full" style={{ width: `${playPercentage}%` }} />
                    </div>
                ) : null}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-3 shrink-0 self-center">
                <IconButton
                    label={t('play')}
                    className="cursor-pointer text-foreground hover:text-muted-foreground active:scale-90"
                    onClick={(e) => {
                        e.stopPropagation()
                        void play()
                    }}
                >
                    <CirclePlay size={32} strokeWidth={1.5} aria-hidden="true" />
                </IconButton>
                {onQueue && (
                    <IconButton
                        label={t('triage-queue')}
                        className="cursor-pointer text-muted-foreground hover:text-foreground active:scale-90"
                        onClick={(e) => {
                            e.stopPropagation()
                            onQueue()
                        }}
                    >
                        <ListPlus size={ICON_SIZE} aria-hidden="true" />
                    </IconButton>
                )}
                {onArchive && (
                    <IconButton
                        label={t('triage-archive')}
                        className="cursor-pointer text-muted-foreground hover:text-foreground active:scale-90"
                        onClick={(e) => {
                            e.stopPropagation()
                            onArchive()
                        }}
                    >
                        <Archive size={ICON_SIZE} aria-hidden="true" />
                    </IconButton>
                )}
                {onDismiss && (
                    <IconButton
                        label={t('triage-dismiss')}
                        className="cursor-pointer text-muted-foreground hover:text-foreground active:scale-90"
                        onClick={(e) => {
                            e.stopPropagation()
                            onDismiss()
                        }}
                    >
                        <X size={ICON_SIZE} aria-hidden="true" />
                    </IconButton>
                )}
            </div>
        </div>
    )
}
