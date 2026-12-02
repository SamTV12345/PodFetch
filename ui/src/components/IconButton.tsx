import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'type' | 'children'> & {
    /** What the button does; read out by screen readers and shown as tooltip. */
    label: string
    children: ReactNode
}

/**
 * A button that shows only an icon. Use it instead of putting `onClick` on an
 * icon, so it can be reached with the keyboard and has an accessible name.
 */
export const IconButton = ({ label, className, children, ...rest }: IconButtonProps) => (
    <button
        type="button"
        aria-label={label}
        title={label}
        className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-md cursor-pointer',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)',
            'disabled:cursor-not-allowed disabled:opacity-50',
            className,
        )}
        {...rest}
    >
        {children}
    </button>
)
