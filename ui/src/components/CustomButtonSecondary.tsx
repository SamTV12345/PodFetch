import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const CustomButtonSecondary = ({ className, type = 'button', ...props }: ComponentProps<'button'>) => (
    <button
        type={type}
        className={cn(
            'inline-flex items-center justify-center gap-2 border border-foreground leading-none px-4 py-3 rounded-lg shadow-raised hover:shadow-lifted text-left text-sm text-foreground transition-shadow disabled:opacity-50 disabled:shadow-none',
            className,
        )}
        {...props}
    />
)
