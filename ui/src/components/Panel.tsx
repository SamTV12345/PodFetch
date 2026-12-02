import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Heading2 } from './Heading2'

type PanelProps = Omit<ComponentProps<'section'>, 'title'> & {
    title?: ReactNode
    description?: ReactNode
    /** On the right of the title. */
    actions?: ReactNode
}

/** A bordered card for a section of a page. */
export const Panel = ({ title, description, actions, className, children, ...props }: PanelProps) => (
    <section className={cn('rounded-xl border border-border bg-card p-5 sm:p-6', className)} {...props}>
        {(title || actions) && (
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    {title && <Heading2>{title}</Heading2>}
                    {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
                </div>
                {actions}
            </div>
        )}
        {children}
    </section>
)

/** A bordered card whose rows are separated by lines, e.g. a list of episodes. */
export const ListCard = ({ className, ...props }: ComponentProps<'div'>) => (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card', className)} {...props} />
)
