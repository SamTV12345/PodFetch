import { ADMIN_ROLE } from '@/features/admin/roles'
import { $api } from '@/lib/http'

/** The signed-in user (`/users/me`), shared by everything that needs it through the query cache. */
export const useCurrentUser = () =>
    $api.useQuery('get', '/api/v1/users/{username}', { params: { path: { username: 'me' } } })

/** Whether the signed-in user may administrate (false while loading). */
export const useIsAdmin = () => useCurrentUser().data?.role === ADMIN_ROLE
