import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Heading1 } from './Heading1'

type PageHeaderProps = {
    title: string
    /** One line under the title. */
    description?: ReactNode
    /** Next to the title, e.g. a refresh button or a filter. */
    adornment?: ReactNode
    /** On the right: the page's main actions. */
    actions?: ReactNode
    className?: string
}

/** A page's title, description and main actions. */
export const PageHeader = ({ title, description, adornment, actions, className }: PageHeaderProps) => (
    <div className={cn('mb-7 flex flex-wrap items-end justify-between gap-4', className)}>
        <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
                <Heading1>{title}</Heading1>
                {adornment}
            </div>
            {description && <p className="mt-1 text-[0.9375rem] text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
)
