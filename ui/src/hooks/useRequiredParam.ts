import { useParams } from 'react-router-dom'

/**
 * A path parameter the route always has (e.g. `:id` in `podcasts/:id`).
 * Throws instead of returning `undefined`, so a wrong route shows up right
 * away rather than as requests for `/podcasts/undefined`.
 */
export const useRequiredParam = (name: string): string => {
    const value = useParams()[name]
    if (value === undefined) {
        throw new Error(`Route parameter "${name}" is missing`)
    }
    return value
}
