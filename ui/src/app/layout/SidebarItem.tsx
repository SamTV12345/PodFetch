import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import useCommon from '../CommonSlice'

type SidebarItemProps = {
    path: string
    translationKey: string
    /** Shown at the end of the row, e.g. a count. */
    trailing?: ReactNode
}

/** The sidebar overlays the page below md; following a link closes it there. */
const closesSidebar = () => window.matchMedia('(width < 48rem)').matches

export const SidebarItem = ({ path, translationKey, trailing }: SidebarItemProps) => {
    const { t } = useTranslation()
    const setSidebarCollapsed = useCommon((state) => state.setSidebarCollapsed)

    return (
        <li>
            <NavLink
                className={({ isActive }) =>
                    cn(
                        'flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-accent',
                        isActive &&
                            'bg-sidebar-accent font-semibold ring-1 ring-sidebar-border hover:bg-sidebar-accent',
                    )
                }
                to={path}
                onClick={() => {
                    if (closesSidebar()) setSidebarCollapsed(true)
                }}
            >
                <span>{t(translationKey)}</span>
                {trailing}
            </NavLink>
        </li>
    )
}

/** A labelled group of sidebar links. */
export const SidebarGroup = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="flex flex-col gap-0.5">
        <span className="px-2.5 pb-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            {label}
        </span>
        <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
)
