import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const CustomButtonSecondary = ({ className, type = 'button', ...props }: ComponentProps<'button'>) => (
    <button
        type={type}
        className={cn(
            'inline-flex h-10 items-center justify-center gap-2 border border-input bg-card hover:bg-accent px-4 rounded-lg text-left text-sm text-foreground transition-colors disabled:opacity-50 disabled:hover:bg-card',
            className,
        )}
        {...props}
    />
)
