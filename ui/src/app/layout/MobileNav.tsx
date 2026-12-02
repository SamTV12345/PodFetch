import { Compass, Home, Library, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import useCommon from '../CommonSlice'

const itemClass = 'flex flex-col items-center gap-0.75 py-1.5 text-[0.6875rem] text-muted-foreground'

const Item = ({ to, icon, label }: { to: string; icon: ReactNode; label: string }) => (
    <NavLink to={to} className={({ isActive }) => cn(itemClass, isActive && 'font-semibold text-foreground')}>
        {icon}
        {label}
    </NavLink>
)

/** Below md: the main destinations as a tab bar along the bottom. */
export const MobileNav = () => {
    const { t } = useTranslation()
    const setSearchOpen = useCommon((state) => state.setSearchOpen)

    return (
        <nav
            aria-label={t('mobile-navigation')}
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-background px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1 md:hidden"
        >
            <Item to="/home/view" icon={<Home size={20} aria-hidden="true" />} label={t('homepage')} />
            <Item to="/podcasts" icon={<Library size={20} aria-hidden="true" />} label={t('nav-library')} />
            <Item to="/discover" icon={<Compass size={20} aria-hidden="true" />} label={t('discover')} />
            <button type="button" className={itemClass} onClick={() => setSearchOpen(true)}>
                <Search size={20} aria-hidden="true" />
                {t('search')}
            </button>
        </nav>
    )
}
