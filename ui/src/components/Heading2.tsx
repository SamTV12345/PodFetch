import type { FC } from 'react'

type Heading2Props = {
    children: string
    className?: string
}

export const Heading2: FC<Heading2Props> = ({ children, className = '' }) => {
    return (
        <h2 className={`font-heading font-semibold leading-tight! text-xl xs:text-2xl text-foreground ${className}`}>
            {children}
        </h2>
    )
}
