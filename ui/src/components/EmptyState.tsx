import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type EmptyStateProps = {
    icon: ReactNode
    title: string
    description?: ReactNode
    /** E.g. a link to where the list gets filled. */
    action?: ReactNode
    className?: string
}

/** A dashed card that says a list is empty and what to do about it. */
export const EmptyState = ({ icon, title, description, action, className }: EmptyStateProps) => (
    <div
        className={cn(
            'flex flex-col items-start gap-5 rounded-xl border border-dashed border-input bg-card p-7 sm:flex-row sm:items-center',
            className,
        )}
    >
        <span className="grid h-12 w-12 flex-none place-items-center rounded-xl bg-muted text-muted-foreground">
            {icon}
        </span>
        <span className="flex-1">
            <span className="block text-[0.9375rem] font-semibold text-foreground">{title}</span>
            {description && <span className="block text-sm text-muted-foreground">{description}</span>}
        </span>
        {action}
    </div>
)
