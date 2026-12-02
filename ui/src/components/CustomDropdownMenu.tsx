import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export type MenuItem = {
    icon?: ReactNode
    translationKey: string
} & ({ path: string; onClick?: never } | { onClick: () => void; path?: never })

type CustomDropdownMenuProps = {
    menuItems: MenuItem[]
    trigger: ReactNode
    /** Name of the trigger for screen readers. */
    label: string
}

export const CustomDropdownMenu = ({ menuItems, trigger, label }: CustomDropdownMenuProps) => {
    const { t } = useTranslation()
    const navigate = useNavigate()

    return (
        <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2" aria-label={label}>
                {trigger}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="!w-auto min-w-max py-3 rounded-lg shadow-raised">
                {menuItems.map((item) => (
                    <DropdownMenuItem
                        key={item.translationKey}
                        // Menu items act on click and on Enter alike; a link inside would only follow clicks.
                        onClick={item.path ? () => navigate(item.path) : item.onClick}
                        className="flex items-center gap-2 cursor-pointer px-6 py-2 text-sm text-foreground hover:text-muted-foreground"
                    >
                        {item.icon}
                        <span>{t(item.translationKey)}</span>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
