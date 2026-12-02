import { Moon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { minutesUntil, SLEEP_MINUTES, useSleepTimer } from './sleepTimer'

/** The minutes left, refreshed while a timer runs. */
const useMinutesLeft = (endsAt: number | null) => {
    const [now, setNow] = useState(Date.now)
    useEffect(() => {
        if (endsAt === null) return
        setNow(Date.now())
        const timer = setInterval(() => setNow(Date.now()), 15_000)
        return () => clearInterval(timer)
    }, [endsAt])
    return endsAt === null ? null : minutesUntil(endsAt, now)
}

/** Pauses playback after a chosen number of minutes. */
export const SleepTimerButton = ({ className }: { className?: string }) => {
    const { t } = useTranslation()
    const endsAt = useSleepTimer((state) => state.endsAt)
    const start = useSleepTimer((state) => state.start)
    const cancel = useSleepTimer((state) => state.cancel)
    const minutesLeft = useMinutesLeft(endsAt)

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                aria-label={minutesLeft === null ? t('sleep-timer') : t('sleep-timer-running', { count: minutesLeft })}
                className={cn(
                    'flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs tabular-nums text-foreground transition-colors hover:bg-accent',
                    minutesLeft !== null && 'border-primary text-primary',
                    className,
                )}
            >
                <Moon size={14} aria-hidden="true" />
                {minutesLeft === null ? t('sleep') : t('minutes-short', { count: minutesLeft })}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-40">
                {SLEEP_MINUTES.map((minutes) => (
                    <DropdownMenuItem key={minutes} onClick={() => start(minutes)}>
                        {t('minutes-short', { count: minutes })}
                    </DropdownMenuItem>
                ))}
                {endsAt !== null && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={cancel}>{t('sleep-timer-off')}</DropdownMenuItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
