import { Bell } from 'lucide-react'
import { type ComponentProps, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

const MAX_BADGE_COUNT = 99

/** Bumps a key whenever `count` goes up, so an element keyed on it replays its animation. */
const useIncreaseKey = (count: number) => {
    const [previous, setPrevious] = useState(count)
    const [key, setKey] = useState(0)
    if (count !== previous) {
        setPrevious(count)
        if (count > previous) {
            setKey(key + 1)
        }
    }
    return key
}

type NotificationBellProps = ComponentProps<'button'> & { unreadCount: number }

/** The popover trigger: a bell with the unread count, which pings once when new notifications arrive. */
export const NotificationBell = ({ unreadCount, className, ...buttonProps }: NotificationBellProps) => {
    const { t } = useTranslation()
    const pingKey = useIncreaseKey(unreadCount)
    const hasUnread = unreadCount > 0

    return (
        <button
            type="button"
            {...buttonProps}
            className={cn(
                'relative grid h-10 w-10 place-items-center rounded-lg text-foreground transition-colors hover:bg-accent',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                className,
            )}
            aria-label={t('notifications-open')}
            title={t('notifications-open')}
        >
            <Bell size={18} aria-hidden="true" />
            {hasUnread && pingKey > 0 && (
                <span
                    key={pingKey}
                    className="pointer-events-none absolute inset-0 rounded-lg border-2 border-primary animate-ping [animation-fill-mode:forwards] [animation-iteration-count:1]"
                />
            )}
            {hasUnread && (
                <span className="absolute -right-0.5 -top-0.5 grid min-h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[0.625rem] font-semibold text-primary-foreground bg-primary">
                    {unreadCount > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : unreadCount}
                </span>
            )}
        </button>
    )
}
