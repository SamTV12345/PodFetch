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
                'relative grid h-10 w-10 place-items-center rounded-full border border-border bg-background text-foreground transition-all',
                'hover:text-foreground hover:ring-4 hover:ring-foreground/5',
                'focus-visible:outline-none focus-visible:ring-2 ring-foreground',
                hasUnread && 'text-foreground border-foreground',
                className,
            )}
            aria-label={t('notifications-open')}
            title={t('notifications-open')}
        >
            <Bell size={20} className={cn(hasUnread && 'fill-current')} aria-hidden="true" />
            {hasUnread && pingKey > 0 && (
                <span
                    key={pingKey}
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-foreground animate-ping [animation-iteration-count:1]"
                />
            )}
            {hasUnread && (
                <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full px-1 text-[0.625rem] font-semibold text-background bg-foreground">
                    {unreadCount > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : unreadCount}
                </span>
            )}
        </button>
    )
}
