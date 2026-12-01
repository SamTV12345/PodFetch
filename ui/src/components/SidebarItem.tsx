import type { FC, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import useCommon from '../store/CommonSlice'

type SidebarItemProps = {
    path: string
    translationKey: string
    icon: ReactNode
    spaceBefore?: boolean
}

export const SidebarItem: FC<SidebarItemProps> = ({ path, translationKey, icon, spaceBefore }) => {
    const setSidebarCollapsed = useCommon((state) => state.setSidebarCollapsed)
    const { t } = useTranslation()

    const minimizeOnMobile = () => {
        if (window.screen.width < 768) {
            setSidebarCollapsed(true)
        }
    }

    return (
        <li className={spaceBefore ? 'space-before' : ''}>
            <NavLink
                className="flex items-center gap-2 px-4 py-3 rounded-lg text-sm transition-colors [&.active]:ui-text-accent hover:bg-[rgba(192,124,3,0.1)] [&.active]:bg-[rgba(192,124,3,0.1)]"
                to={path}
                onClick={minimizeOnMobile}
            >
                {icon}
                <span>{t(translationKey)}</span>
            </NavLink>
        </li>
    )
}
