import { X } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { usePlayback } from '@/features/player/usePlayback'
import { NotificationBell } from './NotificationBell'
import type { ItemActions } from './NotificationItem'
import { NotificationList } from './NotificationList'
import {
    type Notification,
    useDismissAllNotifications,
    useDismissNotifications,
    useMarkAllRead,
    useNotificationList,
    useRetryDownloads,
} from './useNotifications'

const PHONE = '(width < 40rem)'

/** Phones get the list as a sheet over the page, larger screens a panel under the bell. */
const phoneQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia(PHONE) : undefined)
const useIsPhone = () =>
    useSyncExternalStore(
        (onChange) => {
            const query = phoneQuery()
            query?.addEventListener('change', onChange)
            return () => query?.removeEventListener('change', onChange)
        },
        () => phoneQuery()?.matches ?? false,
    )

const NO_IDS: ReadonlySet<string> = new Set()

export const Notifications = () => {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const isPhone = useIsPhone()
    const { playEpisode } = usePlayback()
    const query = useNotificationList()
    const markAllRead = useMarkAllRead()
    const dismiss = useDismissNotifications()
    const dismissAll = useDismissAllNotifications()
    const retry = useRetryDownloads()
    const [open, setOpen] = useState(false)
    // What was unread when the list was opened stays marked as new until it closes.
    const [fresh, setFresh] = useState<ReadonlySet<string>>(NO_IDS)

    const notifications = query.data ?? []
    const unreadCount = notifications.filter((notification) => notification.status === 'unread').length

    const changeOpen = (next: boolean) => {
        setOpen(next)
        if (next) {
            const unread = notifications.filter((notification) => notification.status === 'unread')
            setFresh(new Set(unread.map((notification) => notification.id)))
            // Opening the list is seeing it: the badge goes, the entries stay.
            // Marking reloads the list afterwards; reloading now could bring
            // back "unread" from before the server marked them.
            if (unread.length > 0) markAllRead.mutate(undefined)
            else void query.refetch()
        } else {
            setFresh(NO_IDS)
        }
    }

    const actions: ItemActions = {
        open: (notification: Notification) => {
            if (!notification.episode) return
            changeOpen(false)
            navigate(`/podcasts/${notification.episode.podcast_id}/episodes/${notification.episode.id}`)
        },
        play: (notification: Notification) => {
            if (!notification.episode) return
            void playEpisode({ podcastEpisode: notification.episode, podcastHistoryItem: null })
        },
        retry: (list) => retry.mutate(list),
        dismiss: (list) => dismiss.mutate(list.map((notification) => notification.id)),
        retrying: retry.isPending,
    }

    const header = (
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground">{t('notifications-title')}</h2>
                {fresh.size > 0 && (
                    <p className="text-xs text-muted-foreground">{t('notifications-new', { count: fresh.size })}</p>
                )}
            </div>
            <div className="flex items-center gap-1">
                <button
                    type="button"
                    disabled={notifications.length === 0 || dismissAll.isPending}
                    onClick={() => dismissAll.mutate(undefined)}
                    className="cursor-pointer rounded-full border border-border px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                    {t('clear-all')}
                </button>
                {isPhone && (
                    <DialogClose
                        aria-label={t('notifications-close')}
                        className="grid size-8 cursor-pointer place-items-center rounded-full text-foreground hover:bg-accent"
                    >
                        <X size={18} aria-hidden="true" />
                    </DialogClose>
                )}
            </div>
        </div>
    )
    const list = <NotificationList query={query} fresh={fresh} actions={actions} />
    const bell = <NotificationBell unreadCount={unreadCount} onClick={isPhone ? () => changeOpen(true) : undefined} />

    if (isPhone) {
        return (
            <>
                {bell}
                <Dialog open={open} onOpenChange={changeOpen}>
                    <DialogContent
                        showCloseButton={false}
                        className="inset-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-background p-0 ring-0 sm:max-w-none"
                    >
                        <DialogTitle className="sr-only">{t('notifications-title')}</DialogTitle>
                        {header}
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{list}</div>
                    </DialogContent>
                </Dialog>
            </>
        )
    }

    return (
        <Popover open={open} onOpenChange={changeOpen}>
            <PopoverTrigger render={bell} />
            <PopoverContent
                align="end"
                sideOffset={12}
                className="w-[26rem] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-2xl border border-border bg-background p-0 shadow-overlay"
            >
                {header}
                <div className="max-h-[min(32rem,70dvh)] overflow-y-auto overscroll-contain">{list}</div>
            </PopoverContent>
        </Popover>
    )
}
