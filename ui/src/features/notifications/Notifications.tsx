import { RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { NotificationBell } from './NotificationBell'
import { NotificationList } from './NotificationList'
import { useDismissAllNotifications, useDismissNotification, useUnreadNotifications } from './useNotifications'

export const Notifications = () => {
    const { t } = useTranslation()
    const notificationsQuery = useUnreadNotifications()
    const dismiss = useDismissNotification()
    const dismissAll = useDismissAllNotifications()
    const unreadCount = notificationsQuery.data?.length ?? 0

    return (
        <Popover
            onOpenChange={(open) => {
                // Fresh notifications whenever the panel opens.
                if (open) void notificationsQuery.refetch()
            }}
        >
            <PopoverTrigger render={<NotificationBell unreadCount={unreadCount} />} />

            <PopoverContent
                align="end"
                sideOffset={12}
                className="w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border ui-border ui-surface shadow-[0_12px_36px_rgba(0,0,0,var(--shadow-opacity))] p-0"
            >
                <div className="flex items-start justify-between gap-3 border-b ui-border-b px-4 py-3">
                    <div className="min-w-0">
                        <h2 className="text-sm font-semibold ui-text">{t('notifications-title')}</h2>
                        <p className="text-xs ui-text-muted">
                            {unreadCount > 0
                                ? t('notifications-unread', { count: unreadCount })
                                : t('no-notifications')}
                        </p>
                    </div>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            className="grid h-8 w-8 place-items-center rounded-full ui-text hover:ui-text-accent hover:ui-surface-muted transition-colors"
                            onClick={() => void notificationsQuery.refetch()}
                            aria-label={t('notifications-refresh')}
                            title={t('notifications-refresh')}
                        >
                            <RotateCw
                                size={18}
                                className={cn(notificationsQuery.isFetching && 'animate-spin')}
                                aria-hidden="true"
                            />
                        </button>
                        <button
                            type="button"
                            disabled={unreadCount === 0 || dismissAll.isPending}
                            onClick={() => dismissAll.mutate()}
                            className="text-xs px-2.5 py-1.5 rounded-full border ui-border ui-text transition-colors hover:ui-surface-muted disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            {t('clear-all')}
                        </button>
                    </div>
                </div>

                <div className="max-h-[24rem] overflow-y-auto">
                    <NotificationList query={notificationsQuery} onDismiss={(id) => dismiss.mutate(id)} />
                </div>
            </PopoverContent>
        </Popover>
    )
}
