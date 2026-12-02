import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Heading2 = ({ className, ...props }: ComponentProps<'h2'>) => (
    <h2 className={cn('font-heading font-semibold leading-tight text-lg text-foreground', className)} {...props} />
)
