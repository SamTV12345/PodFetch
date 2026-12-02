import type { FC, ReactNode } from 'react'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'

type CustomButtonPrimaryProps = {
    children: ReactNode
    className?: string
    disabled?: boolean
    onClick?: () => void
    type?: 'button' | 'submit' | 'reset'
    loading?: boolean
}

export const CustomButtonPrimary: FC<CustomButtonPrimaryProps> = ({
    children,
    className = '',
    disabled = false,
    onClick,
    type = 'button',
    loading,
}) => {
    return (
        <button
            className={`bg-foreground hover:bg-foreground/85 leading-none px-4 py-3 rounded-lg shadow-raised hover:shadow-lifted text-left text-sm text-background transition disabled:opacity-50 disabled:shadow-none disabled:hover:bg-foreground ${className}`}
            disabled={disabled || loading}
            onClick={onClick}
            type={type}
        >
            {loading ? <LoadingSkeletonSpan width="100px" height="30px" /> : children}
        </button>
    )
}
