import { $api } from '@/lib/http'

/** The signed-in user; their country and language tune the suggestions. */
export const useMe = () =>
    $api.useSuspenseQuery('get', '/api/v1/users/{username}', { params: { path: { username: 'me' } } }).data

/** Podcast Index categories, each with its matching iTunes genre. They rarely change. */
export const useCategories = () =>
    $api.useSuspenseQuery('get', '/api/v1/discover/categories', {}, { staleTime: Number.POSITIVE_INFINITY }).data
