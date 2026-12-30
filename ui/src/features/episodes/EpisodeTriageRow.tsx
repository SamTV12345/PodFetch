import { Archive, ListPlus, Play, X } from 'lucide-react'
import type { FC, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '@/components/IconButton'
import { SafeHtml } from '@/components/SafeHtml'
import { usePlayback } from '@/features/player/usePlayback'
import { formatTime } from '@/lib/time'
import type { components } from '../../../schema'
import { listenedFraction } from './progress'

type EpisodeTriageRowProps = {
    item: components['schemas']['PodcastEpisodeWithHistory']
    /** Shown before the play button, e.g. to move the episode. */
    leading?: ReactNode
    /** Plays the episode; by default only this one. */
    onPlay?: () => void
    /** Add the episode to the waiting list (inbox view). Downloads it first if needed. */
    onQueue?: () => void
    /** Dismiss the episode / remove it from the list. */
    onDismiss?: () => void
    /** Move the episode to the archive (waiting list view). */
    onArchive?: () => void
}

const Action = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
    <IconButton
        label={label}
        className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-95"
        onClick={(event) => {
            event.stopPropagation()
            onClick()
        }}
    >
        {children}
    </IconButton>
)

/** One episode in the inbox, the waiting list or the archive. Use it inside a ListCard. */
export const EpisodeTriageRow: FC<EpisodeTriageRowProps> = ({
    item,
    leading,
    onPlay,
    onQueue,
    onDismiss,
    onArchive,
}) => {
    const { t } = useTranslation()
    const episode = item.podcastEpisode
    const percent = listenedFraction(item.podcastHistoryItem) * 100
    const minutes = Math.round(episode.total_time / 60)
    const { playEpisode } = usePlayback()

    return (
        <div className="flex items-center gap-4 border-b border-border px-4 py-3.5 transition-colors last:border-b-0 hover:bg-accent/40 sm:px-4.5">
            {leading}
            <IconButton
                label={t('play')}
                className="grid h-11 w-11 flex-none place-items-center rounded-full border border-input bg-card text-foreground transition-colors hover:border-primary hover:text-primary active:scale-95"
                // Finished episodes start over right away: triage is about listening, not asking.
                onClick={onPlay ?? (() => void playEpisode(item, 'resume-or-restart'))}
            >
                <Play size={16} fill="currentColor" className="translate-x-px" aria-hidden="true" />
            </IconButton>
            <img
                src={episode.local_image_url}
                alt=""
                className="hidden h-12 w-12 flex-none rounded-lg object-cover sm:block"
            />

            {/* `min-w-0` lets long titles truncate instead of widening the row. */}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate text-sm font-semibold text-foreground">{episode.name}</span>
                <span className="text-xs text-muted-foreground">
                    {[
                        formatTime(episode.date_of_recording),
                        minutes > 0 ? t('minutes-short', { count: minutes }) : null,
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
                <SafeHtml className="line-clamp-1 text-xs text-muted-foreground" html={episode.description} />
                {percent > 0 && (
                    <span className="block h-1 w-35 max-w-full rounded-full bg-border">
                        <span className="block h-1 rounded-full bg-primary" style={{ width: `${percent}%` }} />
                    </span>
                )}
            </div>

            <div className="flex flex-none items-center gap-1">
                {onQueue && (
                    <Action label={t('triage-queue')} onClick={onQueue}>
                        <ListPlus size={18} aria-hidden="true" />
                    </Action>
                )}
                {onArchive && (
                    <Action label={t('triage-archive')} onClick={onArchive}>
                        <Archive size={18} aria-hidden="true" />
                    </Action>
                )}
                {onDismiss && (
                    <Action label={t('triage-dismiss')} onClick={onDismiss}>
                        <X size={18} aria-hidden="true" />
                    </Action>
                )}
            </div>
        </div>
    )
}
