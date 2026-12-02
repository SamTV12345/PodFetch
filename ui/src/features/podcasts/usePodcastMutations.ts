import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Tag } from '@/features/tags/tags'
import { useTagsCache } from '@/features/tags/useTagsCache'
import { client } from '@/lib/http'
import { type PodcastDto, updateCachedPodcast } from './api'

const withTag = (tag: Tag) => (podcast: PodcastDto) =>
    podcast.tags.some((existing) => existing.id === tag.id) ? podcast : { ...podcast, tags: [...podcast.tags, tag] }

const withoutTag = (tagId: string) => (podcast: PodcastDto) => ({
    ...podcast,
    tags: podcast.tags.filter((existing) => existing.id !== tagId),
})

/** Flips a podcast's favorite flag, showing the change right away. */
export const useToggleFavorite = (podcast: PodcastDto) => {
    const queryClient = useQueryClient()
    const setFavored = (favored: boolean) =>
        updateCachedPodcast(queryClient, podcast.id, (p) => ({ ...p, favorites: favored }))

    return useMutation({
        mutationFn: (favored: boolean) => client.PUT('/api/v1/podcasts/favored', { body: { id: podcast.id, favored } }),
        onMutate: (favored) => setFavored(favored),
        onError: (_error, favored) => setFavored(!favored),
    })
}

/** Adds a tag to the podcast or takes it off. */
export const useTogglePodcastTag = (podcastId: string) => {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: async ({ tag, assigned }: { tag: Tag; assigned: boolean }) => {
            const params = { params: { path: { tag_id: tag.id, podcast_id: podcastId } } }
            if (assigned) {
                await client.POST('/api/v1/tags/{tag_id}/{podcast_id}', params)
            } else {
                await client.DELETE('/api/v1/tags/{tag_id}/{podcast_id}', params)
            }
        },
        onSuccess: (_data, { tag, assigned }) =>
            updateCachedPodcast(queryClient, podcastId, assigned ? withTag(tag) : withoutTag(tag.id)),
    })
}

/** Creates a tag and puts it on the podcast. */
export const useCreatePodcastTag = (podcastId: string) => {
    const queryClient = useQueryClient()
    const updateTags = useTagsCache()

    return useMutation({
        mutationFn: async (name: string) => {
            const { data: tag } = await client.POST('/api/v1/tags', { body: { name: name.trim(), color: 'Green' } })
            if (!tag) {
                throw new Error('Creating the tag returned no tag')
            }
            await client.POST('/api/v1/tags/{tag_id}/{podcast_id}', {
                params: { path: { tag_id: tag.id, podcast_id: podcastId } },
            })
            return tag
        },
        onSuccess: (tag) => {
            updateTags((tags) => [...tags, tag])
            updateCachedPodcast(queryClient, podcastId, withTag(tag))
        },
    })
}
