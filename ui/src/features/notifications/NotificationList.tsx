import type { UseQueryResult } from '@tanstack/react-query'
import { BellOff, CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Skeleton } from '@/components/ui/skeleton'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { groupNotifications } from './grouping'
import { FailureGroup, type ItemActions, NotificationItem } from './NotificationItem'
import type { Notification } from './useNotifications'

const LoadingState = () => (
    <div className="space-y-3 p-4">
        {placeholderKeys(3).map((key) => (
            <div className="grid grid-cols-[auto_1fr] items-center gap-3" key={key}>
                <Skeleton className="size-11 rounded-md" />
                <div className="space-y-2">
                    <Skeleton className="h-3 w-full max-w-[14rem]" />
                    <Skeleton className="h-3 w-24" />
                </div>
            </div>
        ))}
    </div>
)

type NotificationListProps = {
    query: UseQueryResult<Notification[]>
    /** Unread when the list was opened: marked as new while it stays open. */
    fresh: ReadonlySet<string>
    actions: ItemActions
}

/** The notifications by day, failed downloads with the same reason as one entry. */
export const NotificationList = ({ query, fresh, actions }: NotificationListProps) => {
    const { t } = useTranslation()

    if (query.isPending) {
        return <LoadingState />
    }
    if (query.isError) {
        return (
            <div className="px-4 py-8 text-center">
                <CircleAlert size={24} className="mb-2 inline-block text-destructive" aria-hidden="true" />
                <p className="text-sm text-foreground">{t('error-occured')}</p>
            </div>
        )
    }
    if (query.data.length === 0) {
        return (
            <div className="px-4 py-12 text-center">
                <BellOff size={32} className="mb-1 inline-block text-subtle-foreground" aria-hidden="true" />
                <p className="text-sm text-foreground">{t('no-notifications')}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t('notifications-empty-description')}</p>
            </div>
        )
    }

    return (
        <section aria-label={t('notifications-title')}>
            {groupNotifications(query.data).map((section) => (
                <section key={section.key} aria-labelledby={`notifications-${section.key}`}>
                    <h3
                        id={`notifications-${section.key}`}
                        className="sticky top-0 z-10 bg-background/95 px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground backdrop-blur"
                    >
                        {t(`notifications-${section.key}`)}
                    </h3>
                    <ul aria-labelledby={`notifications-${section.key}`}>
                        {section.entries.map((entry) =>
                            entry.kind === 'single' ? (
                                <NotificationItem
                                    key={entry.notification.id}
                                    notification={entry.notification}
                                    fresh={fresh.has(entry.notification.id)}
                                    actions={actions}
                                />
                            ) : (
                                <FailureGroup
                                    key={entry.notifications[0]?.id}
                                    reason={entry.reason}
                                    notifications={entry.notifications}
                                    fresh={entry.notifications.some((n) => fresh.has(n.id))}
                                    actions={actions}
                                />
                            ),
                        )}
                    </ul>
                </section>
            ))}
        </section>
    )
}
