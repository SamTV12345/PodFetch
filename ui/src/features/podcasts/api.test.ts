import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { getKey } from '@/lib/queryKeys'
import { aPodcast } from '../../../test/fixtures'
import { addCachedPodcast, type PodcastDto, removeCachedPodcast, updateCachedPodcast } from './api'

const detailKey = (id: string) => [...getKey('/api/v1/podcasts/{id}'), { params: { path: { id } } }]
const searchKey = [...getKey('/api/v1/podcasts/search'), { params: { query: { title: '' } } }]

const setup = () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(detailKey('a'), aPodcast({ id: 'a' }))
    queryClient.setQueryData(detailKey('b'), aPodcast({ id: 'b' }))
    queryClient.setQueryData(searchKey, [aPodcast({ id: 'a' }), aPodcast({ id: 'b' })])
    return queryClient
}

describe('podcast cache helpers', () => {
    it('updates a podcast in its detail and in every list, and nothing else', () => {
        const queryClient = setup()

        updateCachedPodcast(queryClient, 'a', (p) => ({ ...p, name: 'Renamed' }))

        expect(queryClient.getQueryData<PodcastDto>(detailKey('a'))?.name).toBe('Renamed')
        expect(queryClient.getQueryData<PodcastDto>(detailKey('b'))?.name).toBe('Fixture Podcast')
        expect(queryClient.getQueryData<PodcastDto[]>(searchKey)?.map((p) => p.name)).toEqual([
            'Renamed',
            'Fixture Podcast',
        ])
    })

    it('removes a deleted podcast from the lists', () => {
        const queryClient = setup()

        removeCachedPodcast(queryClient, 'a')

        expect(queryClient.getQueryData<PodcastDto[]>(searchKey)?.map((p) => p.id)).toEqual(['b'])
    })

    it('adds a new podcast once, at the top', () => {
        const queryClient = setup()

        addCachedPodcast(queryClient, aPodcast({ id: 'c' }))
        addCachedPodcast(queryClient, aPodcast({ id: 'c' }))

        expect(queryClient.getQueryData<PodcastDto[]>(searchKey)?.map((p) => p.id)).toEqual(['c', 'a', 'b'])
    })
})
