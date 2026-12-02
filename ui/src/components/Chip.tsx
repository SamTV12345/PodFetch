import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type ChipProps = {
    children?: ReactNode
    /** `accent` sets a chip apart (e.g. a shared device or a failed event). */
    tone?: 'default' | 'accent'
}

/** A small label, e.g. a keyword or a status. */
export const Chip = ({ children, tone = 'default' }: ChipProps) => (
    <span
        className={cn(
            'inline-block rounded-sm border px-1.5 py-1 text-xs leading-none whitespace-nowrap',
            tone === 'accent' ? 'border-primary/40 text-primary' : 'border-border text-muted-foreground',
        )}
    >
        {children}
    </span>
)
