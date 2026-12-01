import { useEffect, useState } from 'react'

/** Returns `value`, but only once it has stopped changing for `wait` ms. */
export const useDebouncedValue = <T,>(value: T, wait: number): T => {
    const [debounced, setDebounced] = useState(value)

    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), wait)
        return () => clearTimeout(timer)
    }, [value, wait])

    return debounced
}
