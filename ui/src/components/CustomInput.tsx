import type { InputHTMLAttributes } from 'react'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { cn } from '@/lib/utils'

type CustomInputProps = InputHTMLAttributes<HTMLInputElement> & {
    loading?: boolean
}

/**
 * A text field in the app's style.
 *
 * Keep its value in component state, not in the query cache: a value that
 * only updates asynchronously makes React reset the field after each input
 * event, which cancels IME composition (Chinese, Japanese, Korean input, #2203).
 */
export const CustomInput = ({ loading, className, type = 'text', value, ...props }: CustomInputProps) => {
    if (loading) {
        return <LoadingSkeletonSpan height="30px" width="100px" text="" loading />
    }
    return (
        <input
            type={type}
            value={value ?? ''}
            className={cn(
                'h-10 bg-field border border-input px-3 rounded-lg text-sm text-foreground placeholder:text-subtle-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                className,
            )}
            {...props}
        />
    )
}
