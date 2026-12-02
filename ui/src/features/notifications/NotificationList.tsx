import type { UseQueryResult } from '@tanstack/react-query'
import { BellOff, CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Skeleton } from '@/components/ui/skeleton'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { NotificationItem } from './NotificationItem'
import type { Notification } from './useNotifications'

// Rendering tens of thousands of entries freezes the popover.
const MAX_RENDERED = 200

const LoadingState = () => (
    <div className="p-4 space-y-3">
        {placeholderKeys(3).map((key) => (
            <div className="grid grid-cols-[auto_1fr] items-center gap-3" key={key}>
                <Skeleton className="h-8 w-8 rounded-full" />
                <div className="space-y-2">
                    <Skeleton className="h-3 w-full max-w-[14rem]" />
                    <Skeleton className="h-3 w-16" />
                </div>
            </div>
        ))}
    </div>
)

type NotificationListProps = {
    query: UseQueryResult<Notification[]>
    onDismiss: (id: string) => void
}

export const NotificationList = ({ query, onDismiss }: NotificationListProps) => {
    const { t } = useTranslation()

    if (query.isPending) {
        return <LoadingState />
    }
    if (query.isError) {
        return (
            <div className="px-4 py-8 text-center">
                <CircleAlert size={24} className="text-destructive mb-2 inline-block" aria-hidden="true" />
                <p className="text-sm text-foreground">{t('error-occured')}</p>
            </div>
        )
    }
    if (query.data.length === 0) {
        return (
            <div className="px-4 py-10 text-center">
                <BellOff size={32} className="text-subtle-foreground mb-1 inline-block" aria-hidden="true" />
                <p className="text-sm text-foreground">{t('no-notifications')}</p>
                <p className="text-xs text-muted-foreground mt-1">{t('notifications-empty-description')}</p>
            </div>
        )
    }

    const hidden = query.data.length - MAX_RENDERED
    return (
        <>
            <ul aria-label={t('notifications-title')}>
                {query.data.slice(0, MAX_RENDERED).map((notification) => (
                    <NotificationItem
                        key={notification.id}
                        notification={notification}
                        onDismiss={() => onDismiss(notification.id)}
                    />
                ))}
            </ul>
            {hidden > 0 && (
                <p className="px-4 py-3 text-center text-xs text-muted-foreground">
                    {t('notifications-more', { count: hidden })}
                </p>
            )}
        </>
    )
}
