import type { ComponentProps } from 'react'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { cn } from '@/lib/utils'

type CustomButtonPrimaryProps = ComponentProps<'button'> & {
    /** Disables the button and shows a placeholder while something runs. */
    loading?: boolean
}

export const CustomButtonPrimary = ({
    children,
    className,
    disabled,
    loading = false,
    type = 'button',
    ...props
}: CustomButtonPrimaryProps) => (
    <button
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
            'inline-flex h-10 items-center gap-2 bg-primary hover:bg-primary/90 px-4 rounded-lg text-left text-sm font-semibold text-primary-foreground transition-colors disabled:opacity-50 disabled:hover:bg-primary',
            className,
        )}
        {...props}
    >
        {loading ? <LoadingSkeletonSpan width="100px" height="30px" /> : children}
    </button>
)
