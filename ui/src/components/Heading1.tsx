import type { FC } from 'react'

type Heading1Props = {
    children: string
    className?: string
}

export const Heading1: FC<Heading1Props> = ({ children, className = '' }) => {
    return (
        <h1 className={`font-heading font-semibold leading-none! text-3xl xs:text-4xl text-foreground ${className}`}>
            {children}
        </h1>
    )
}
