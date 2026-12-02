import type { FC, ReactNode } from 'react'

type CustomButtonSecondaryProps = {
    children: ReactNode
    className?: string
    disabled?: boolean
    onClick?: () => void
    type?: 'button' | 'submit' | 'reset'
}

export const CustomButtonSecondary: FC<CustomButtonSecondaryProps> = ({
    children,
    className = '',
    disabled = false,
    onClick,
    type,
}) => {
    return (
        <button
            className={`inline-flex items-center justify-center border border-foreground leading-none px-4 py-3 rounded-lg shadow-raised hover:shadow-lifted text-left text-sm text-foreground transition-shadow disabled:opacity-50 disabled:shadow-none ${className}`}
            disabled={disabled}
            onClick={onClick}
            type={type}
        >
            {children}
        </button>
    )
}
