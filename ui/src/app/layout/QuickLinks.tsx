import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'

export type QuickLink = { to: string; label: string }

/**
 * Below md the sidebar hides behind the menu button; this row of chips
 * puts the pages of a section within one tap.
 */
export const QuickLinks = ({ links, label }: { links: QuickLink[]; label: string }) => {
    const { t } = useTranslation()
    return (
        <nav aria-label={label} className="-mx-1 overflow-x-auto px-1 md:hidden">
            <ul className="flex w-max gap-2">
                {links.map((link) => (
                    <li key={link.to}>
                        <NavLink
                            to={link.to}
                            end
                            className={({ isActive }) =>
                                cn(
                                    'flex h-9 items-center whitespace-nowrap rounded-full border border-input bg-card px-3.5 text-sm text-foreground transition-colors hover:bg-accent',
                                    isActive && 'border-foreground bg-foreground text-background hover:bg-foreground',
                                )
                            }
                        >
                            {t(link.label)}
                        </NavLink>
                    </li>
                ))}
            </ul>
        </nav>
    )
}

/** The library's pages, in the sidebar's order. */
export const LIBRARY_LINKS: QuickLink[] = [
    { to: '/podcasts', label: 'all-subscriptions' },
    { to: '/favorites', label: 'favorites' },
    { to: '/home/playlist', label: 'playlists' },
    { to: '/episodes', label: 'episodes-archive' },
    { to: '/tags', label: 'tag_other' },
]

/** Listening pages that are not in the bottom bar. */
export const LISTEN_LINKS: QuickLink[] = [
    { to: '/timeline', label: 'timeline' },
    { to: '/waiting-list', label: 'waiting-list' },
]

/** The pages that show a section's chips, and which. */
const SECTIONS: { pages: string[]; links: QuickLink[]; label: string }[] = [
    { pages: ['/home/view', ...LISTEN_LINKS.map((link) => link.to)], links: LISTEN_LINKS, label: 'nav-listen' },
    { pages: LIBRARY_LINKS.map((link) => link.to), links: LIBRARY_LINKS, label: 'nav-library' },
]

/** The chips of the section the current page belongs to; on detail pages none. */
export const SectionLinks = () => {
    const { t } = useTranslation()
    const { pathname } = useLocation()
    const page = pathname.replace(/\/$/, '')
    const section = SECTIONS.find((candidate) => candidate.pages.includes(page))
    if (!section) return null
    return (
        <div className="mb-5 md:hidden">
            <QuickLinks links={section.links} label={t(section.label)} />
        </div>
    )
}
