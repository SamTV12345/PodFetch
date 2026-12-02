import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Heading1 = ({ className, ...props }: ComponentProps<'h1'>) => (
    <h1
        className={cn('font-heading font-bold leading-tight tracking-[-0.02em] text-3xl text-foreground', className)}
        {...props}
    />
)
