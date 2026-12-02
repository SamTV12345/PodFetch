import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import useCommon from '../CommonSlice'

type SidebarItemProps = {
    path: string
    translationKey: string
    icon: ReactNode
    /** Starts a new group of links. */
    spaceBefore?: boolean
    className?: string
}

/** The sidebar overlays the page below md; following a link closes it there. */
const closesSidebar = () => window.matchMedia('(width < 48rem)').matches

export const SidebarItem = ({ path, translationKey, icon, spaceBefore = false, className }: SidebarItemProps) => {
    const { t } = useTranslation()
    const setSidebarCollapsed = useCommon((state) => state.setSidebarCollapsed)

    return (
        <li className={cn(spaceBefore && 'mt-4', className)}>
            <NavLink
                className={({ isActive }) =>
                    cn(
                        'flex items-center gap-2 px-4 py-3 rounded-lg text-sm transition-colors hover:bg-primary/10',
                        isActive && 'bg-primary/10 text-foreground',
                    )
                }
                to={path}
                onClick={() => {
                    if (closesSidebar()) setSidebarCollapsed(true)
                }}
            >
                {icon}
                <span>{t(translationKey)}</span>
            </NavLink>
        </li>
    )
}
