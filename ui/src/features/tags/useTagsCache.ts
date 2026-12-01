import { useQueryClient } from '@tanstack/react-query'
import { getKey } from '@/lib/queryKeys'
import type { Tag } from './tags'

/** Updates the cached tag list after a create, rename or delete. */
export const useTagsCache = () => {
    const queryClient = useQueryClient()
    return (update: (tags: Tag[]) => Tag[]) =>
        queryClient.setQueryData<Tag[]>(getKey('/api/v1/tags'), (tags) => (tags ? update(tags) : tags))
}
