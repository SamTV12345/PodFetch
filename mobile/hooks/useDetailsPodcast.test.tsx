import { act, renderHook, waitFor } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { queryWrapper } from '@/test/render'
import { useDetailsPodcast } from './useDetailsPodcast'

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ id: '42' }) }))

beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
})

it('loads podcast and episodes for the id in the route and caches the podcast', async () => {
    mockApi({
        'GET /api/v1/podcasts/42': { json: aPodcast({ id: '42', name: 'Lage der Nation' }) },
        'GET /api/v1/podcasts/42/episodes': { json: [{ podcastEpisode: anEpisode() }] },
    })

    const { result } = await renderHook(() => useDetailsPodcast(), { wrapper: queryWrapper() })

    await waitFor(() => expect(result.current.podcastDetailedData.data?.name).toBe('Lage der Nation'))
    await waitFor(() => expect(result.current.dataEpisodes.data).toHaveLength(1))
    expect((useStore.getState() as unknown as Record<string, { name: string }>)['42'].name).toBe('Lage der Nation')
})

it('reloads the podcast after it was marked as favorite', async () => {
    let favored = false
    mockApi({
        'GET /api/v1/podcasts/42': () => ({ json: aPodcast({ id: '42', favorites: favored }) }),
        'GET /api/v1/podcasts/42/episodes': { json: [] },
        'PUT /api/v1/podcasts/favored': () => {
            favored = true
            return { json: {} }
        },
    })
    const { result } = await renderHook(() => useDetailsPodcast(), { wrapper: queryWrapper() })
    await waitFor(() => expect(result.current.podcastDetailedData.data?.favorites).toBe(false))

    await act(async () => {
        await result.current.updateFavored.mutateAsync({ body: { id: '42', favored: true } as never })
    })

    await waitFor(() => expect(result.current.podcastDetailedData.data?.favorites).toBe(true))
    expect(requestsTo('PUT /api/v1/podcasts/favored')[0].body).toEqual({ id: '42', favored: true })
})
