import { CheckCircle2, ChevronDown, Play, RotateCw, TriangleAlert, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Artwork } from '@/components/Artwork'
import { formatTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { failure, parseNotificationTime } from './grouping'
import type { Notification } from './useNotifications'

export type ItemActions = {
    open: (notification: Notification) => void
    play: (notification: Notification) => void
    retry: (notifications: Notification[]) => void
    dismiss: (notifications: Notification[]) => void
    retrying: boolean
}

const isFailure = (notification: Notification) => notification.typeOfMessage === 'DownloadFailed'

/** "Bad Request: YouTube needs yt-dlp" reads better without the error kind in front. */
export const shortReason = (reason: string) => reason.replace(/^(Bad Request|Error|Not Found|Unknown):\s*/i, '')

const time = (notification: Notification) =>
    formatTime(new Date(parseNotificationTime(notification.createdAt)).toISOString())

const IconButton = ({
    label,
    onClick,
    disabled,
    children,
}: {
    label: string
    onClick: () => void
    disabled?: boolean
    children: ReactNode
}) => (
    <button
        type="button"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={onClick}
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
    >
        {children}
    </button>
)

/** The episode's cover (else the podcast's), marked when the download failed. */
const Cover = ({ notification, failed }: { notification: Notification; failed: boolean }) => {
    const sources = [notification.episode?.image_url, notification.podcastImageUrl]
    const hasCover = sources.some(Boolean)
    const Icon = failed ? TriangleAlert : CheckCircle2
    return (
        <span className="relative size-11 shrink-0">
            {hasCover ? (
                <Artwork sources={sources} className="size-11 rounded-md bg-muted object-cover" />
            ) : (
                <span className="grid size-11 place-items-center rounded-md bg-muted">
                    <Icon size={18} className={failed ? 'text-destructive' : 'text-foreground'} aria-hidden="true" />
                </span>
            )}
            {hasCover && failed && (
                <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-background">
                    <TriangleAlert size={14} className="text-destructive" aria-hidden="true" />
                </span>
            )}
        </span>
    )
}

/** Why a download failed: the first lines, the rest behind "Details". */
const Reason = ({ reason }: { reason: string }) => {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const short = shortReason(reason)
    return (
        <div className="mt-1 text-xs text-muted-foreground">
            <p className={cn('break-words', !open && 'line-clamp-1')}>{short}</p>
            {short.length > 60 && (
                <button
                    type="button"
                    aria-expanded={open}
                    className="cursor-pointer text-foreground underline underline-offset-2"
                    onClick={() => setOpen(!open)}
                >
                    {open ? t('notification-less') : t('notification-details')}
                </button>
            )}
        </div>
    )
}

const Row = ({ fresh, children }: { fresh: boolean; children: ReactNode }) => {
    const { t } = useTranslation()
    return (
        <li
            className={cn(
                'relative flex items-start gap-3 px-4 py-3 transition-colors animate-in fade-in duration-150',
                fresh && 'bg-primary/5',
            )}
        >
            {fresh && (
                <span className="absolute top-1/2 left-1.5 size-1.5 -translate-y-1/2 rounded-full bg-primary">
                    <span className="sr-only">{t('notification-new')}</span>
                </span>
            )}
            {children}
        </li>
    )
}

type NotificationItemProps = {
    notification: Notification
    fresh: boolean
    actions: ItemActions
}

/** One notification: cover, episode and podcast, and what can be done about it. */
export const NotificationItem = ({ notification, fresh, actions }: NotificationItemProps) => {
    const { t } = useTranslation()
    const failed = isFailure(notification)
    const { name, reason } = failure(notification)
    const { episode } = notification
    const what = failed ? t('notification-download-failed') : t('notification-downloaded')
    const meta = [what, notification.podcastName, time(notification)].filter(Boolean).join(' · ')

    return (
        <Row fresh={fresh}>
            <Cover notification={notification} failed={failed} />
            <div className="min-w-0 flex-1">
                {episode ? (
                    <button
                        type="button"
                        className="line-clamp-2 cursor-pointer text-left text-sm font-medium text-foreground hover:underline"
                        onClick={() => actions.open(notification)}
                    >
                        {name}
                    </button>
                ) : (
                    <p className="line-clamp-2 text-sm font-medium break-words text-foreground">{name}</p>
                )}
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{meta}</p>
                {reason && <Reason reason={reason} />}
            </div>
            <div className="flex shrink-0 items-center">
                {episode && !failed && (
                    <IconButton label={t('play')} onClick={() => actions.play(notification)}>
                        <Play size={16} fill="currentColor" aria-hidden="true" />
                    </IconButton>
                )}
                {episode && failed && (
                    <IconButton
                        label={t('notification-retry')}
                        disabled={actions.retrying}
                        onClick={() => actions.retry([notification])}
                    >
                        <RotateCw size={16} aria-hidden="true" />
                    </IconButton>
                )}
                <IconButton label={t('notifications-dismiss')} onClick={() => actions.dismiss([notification])}>
                    <X size={16} aria-hidden="true" />
                </IconButton>
            </div>
        </Row>
    )
}

type FailureGroupProps = {
    reason: string
    notifications: Notification[]
    fresh: boolean
    actions: ItemActions
}

/** Downloads that failed for the same reason, as one entry that opens to the episodes. */
export const FailureGroup = ({ reason, notifications, fresh, actions }: FailureGroupProps) => {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const retryable = notifications.filter((notification) => notification.episode)
    const newest = notifications[0] as Notification

    return (
        <Row fresh={fresh}>
            <span className="grid size-11 shrink-0 place-items-center rounded-md bg-destructive/10">
                <TriangleAlert size={18} className="text-destructive" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
                <button
                    type="button"
                    aria-expanded={open}
                    className="flex cursor-pointer items-center gap-1 text-left text-sm font-medium text-foreground"
                    onClick={() => setOpen(!open)}
                >
                    {t('notification-downloads-failed', { count: notifications.length })}
                    <ChevronDown
                        size={14}
                        className={cn('transition-transform', open && 'rotate-180')}
                        aria-hidden="true"
                    />
                </button>
                <p className="mt-0.5 text-xs text-muted-foreground">{time(newest)}</p>
                <Reason reason={reason} />
                {open && (
                    <ul className="mt-2 flex flex-col gap-1 border-l border-border pl-3">
                        {notifications.map((notification) => (
                            <li key={notification.id} className="flex items-center gap-2">
                                <div className="min-w-0 flex-1">
                                    {notification.episode ? (
                                        <button
                                            type="button"
                                            className="block max-w-full cursor-pointer truncate text-left text-sm text-foreground hover:underline"
                                            onClick={() => actions.open(notification)}
                                        >
                                            {failure(notification).name}
                                        </button>
                                    ) : (
                                        <p className="truncate text-sm text-foreground">{failure(notification).name}</p>
                                    )}
                                    {notification.podcastName && (
                                        <p className="truncate text-xs text-muted-foreground">
                                            {notification.podcastName}
                                        </p>
                                    )}
                                </div>
                                {notification.episode && (
                                    <IconButton
                                        label={t('notification-retry')}
                                        disabled={actions.retrying}
                                        onClick={() => actions.retry([notification])}
                                    >
                                        <RotateCw size={14} aria-hidden="true" />
                                    </IconButton>
                                )}
                                <IconButton
                                    label={t('notifications-dismiss')}
                                    onClick={() => actions.dismiss([notification])}
                                >
                                    <X size={14} aria-hidden="true" />
                                </IconButton>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <div className="flex shrink-0 items-center">
                {retryable.length > 0 && (
                    <IconButton
                        label={t('notification-retry-all')}
                        disabled={actions.retrying}
                        onClick={() => actions.retry(retryable)}
                    >
                        <RotateCw size={16} aria-hidden="true" />
                    </IconButton>
                )}
                <IconButton label={t('notification-dismiss-group')} onClick={() => actions.dismiss(notifications)}>
                    <X size={16} aria-hidden="true" />
                </IconButton>
            </div>
        </Row>
    )
}
