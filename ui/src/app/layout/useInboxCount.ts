import { $api } from '@/lib/http'

/** How many episodes wait in the inbox. */
export const useInboxCount = () => $api.useQuery('get', '/api/v1/episodes/inbox/count').data?.count ?? 0

/** The count as a badge shows it. */
export const shortCount = (count: number) => (count > 99 ? '99+' : String(count))
