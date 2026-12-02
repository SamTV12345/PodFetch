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
            'inline-flex items-center gap-2 bg-foreground hover:bg-foreground/85 leading-none px-4 py-3 rounded-lg shadow-raised hover:shadow-lifted text-left text-sm text-background transition disabled:opacity-50 disabled:shadow-none disabled:hover:bg-foreground',
            className,
        )}
        {...props}
    >
        {loading ? <LoadingSkeletonSpan width="100px" height="30px" /> : children}
    </button>
)
