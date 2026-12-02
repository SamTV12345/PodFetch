import type { paths } from '../../schema'

/** API paths that have a GET operation. */
export type GetPath = {
    [P in keyof paths]: paths[P] extends { get: unknown } ? P : never
}[keyof paths]

/**
 * Prefix key for every cached GET of `path`, whatever its parameters.
 *
 * `$api.useQuery('get', path, init)` caches under `['get', path, init]`, so
 * this prefix matches all of them, e.g. the episode lists of every podcast:
 *
 *     queryClient.setQueriesData({ queryKey: getKey('/api/v1/podcasts/{id}/episodes') }, update)
 */
export const getKey = <P extends GetPath>(path: P) => ['get', path] as const

/**
 * Paginated queries cache pages (`{ pages, pageParams }`) instead of a plain
 * response. Their keys end with this marker, so they never share a cache
 * entry with a plain query of the same path and parameters.
 */
export const INFINITE = 'infinite' as const
