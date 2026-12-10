import { Compass, Home, Inbox, Library, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import useCommon from '../CommonSlice'
import { LIBRARY_LINKS } from './QuickLinks'
import { shortCount, useInboxCount } from './useInboxCount'

const itemClass = 'flex flex-col items-center gap-0.75 py-1.5 text-[0.6875rem] text-muted-foreground'

const Item = ({
    to,
    icon,
    label,
    active,
}: {
    to: string
    icon: ReactNode
    label: string
    /** Also highlighted on these pages, e.g. the library's sub pages. */
    active?: boolean
}) => (
    <NavLink
        to={to}
        className={({ isActive }) => cn(itemClass, (isActive || active) && 'font-semibold text-foreground')}
    >
        {icon}
        {label}
    </NavLink>
)

/** The inbox icon with the number of new episodes on it. */
const InboxIcon = () => {
    const { t } = useTranslation()
    const count = useInboxCount()
    return (
        <span className="relative">
            <Inbox size={20} aria-hidden="true" />
            {count > 0 && (
                <span className="absolute -right-2.5 -top-1.5 min-w-4.5 rounded-full bg-primary px-1 text-center text-[0.625rem] font-semibold leading-4.5 text-primary-foreground tabular-nums">
                    <span aria-hidden="true">{shortCount(count)}</span>
                    <span className="sr-only">{t('inbox-count', { count })}</span>
                </span>
            )}
        </span>
    )
}

/** Below md: the main destinations as a tab bar along the bottom. */
export const MobileNav = () => {
    const { t } = useTranslation()
    const setSearchOpen = useCommon((state) => state.setSearchOpen)
    const { pathname } = useLocation()
    const inLibrary = LIBRARY_LINKS.some((link) => pathname === link.to || pathname.startsWith(`${link.to}/`))

    return (
        <nav
            aria-label={t('mobile-navigation')}
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-background px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1 md:hidden"
        >
            <Item to="/home/view" icon={<Home size={20} aria-hidden="true" />} label={t('homepage')} />
            <Item to="/inbox" icon={<InboxIcon />} label={t('inbox')} />
            <Item
                to="/podcasts"
                icon={<Library size={20} aria-hidden="true" />}
                label={t('nav-library')}
                active={inLibrary}
            />
            <Item to="/discover" icon={<Compass size={20} aria-hidden="true" />} label={t('discover')} />
            <button type="button" className={itemClass} onClick={() => setSearchOpen(true)}>
                <Search size={20} aria-hidden="true" />
                {t('search')}
            </button>
        </nav>
    )
}
