import type { FC, ReactNode } from 'react'
import { Skeleton } from './skeleton'

type LoadingSkeletonProps = {
    loading?: boolean
    text: ReactNode
}

export const LoadingSkeletonDD: FC<LoadingSkeletonProps> = ({ loading, text }) => {
    return (
        <dd className="text-muted-foreground">{loading === true ? <Skeleton style={{ height: '100%' }} /> : text}</dd>
    )
}
