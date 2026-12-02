import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'

export type TabNavItem = { to: string; label: string; icon?: ReactNode }

/** Tabs that are routes: the active one is underlined. */
export const TabNav = ({ items, label, className }: { items: TabNavItem[]; label: string; className?: string }) => (
    <nav aria-label={label} className={className}>
        <ul className="flex gap-2 border-b border-border text-sm text-muted-foreground whitespace-nowrap">
            {items.map((item) => (
                <li key={item.to}>
                    <NavLink
                        to={item.to}
                        className={({ isActive }) =>
                            cn(
                                'flex items-center gap-2 px-2 py-3 -mb-px border-b-2 border-transparent hover:text-foreground',
                                isActive && 'border-foreground text-foreground',
                            )
                        }
                    >
                        {item.icon}
                        {item.label}
                    </NavLink>
                </li>
            ))}
        </ul>
    </nav>
)
