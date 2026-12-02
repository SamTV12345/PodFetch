import { Bell, CheckCircle2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SafeHtml } from '@/components/SafeHtml'
import { formatTime } from '@/lib/time'
import type { Notification } from './useNotifications'

type NotificationItemProps = {
    notification: Notification
    onDismiss: () => void
}

export const NotificationItem = ({ notification, onDismiss }: NotificationItemProps) => {
    const { t } = useTranslation()
    const isDownload = notification.typeOfMessage === 'Download'
    const Icon = isDownload ? CheckCircle2 : Bell
    // Rendered as HTML, so the episode name is escaped on the way in.
    const html = isDownload
        ? t('notification.episode-now-available', {
              episode: notification.message,
              interpolation: { escapeValue: true },
          })
        : notification.message

    return (
        <li className="grid grid-cols-[auto_1fr_auto] items-start gap-3 px-4 py-3 border-b border-b-border last:border-b-0 animate-in fade-in slide-in-from-top-2 duration-150">
            <Icon size={18} className="mt-0.5 text-foreground" aria-hidden="true" />
            <div className="min-w-0">
                <SafeHtml as="p" className="text-sm leading-5 text-foreground break-words" html={html} />
                <p className="text-xs text-muted-foreground mt-1">{formatTime(notification.createdAt)}</p>
            </div>
            <button
                type="button"
                className="grid h-7 w-7 place-items-center rounded-full text-subtle-foreground hover:text-foreground hover:bg-accent transition-colors"
                onClick={onDismiss}
                aria-label={t('notifications-dismiss')}
                title={t('notifications-dismiss')}
            >
                <X size={18} aria-hidden="true" />
            </button>
        </li>
    )
}
