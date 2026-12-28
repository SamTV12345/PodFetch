import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { cacheQueue, getQueuedEpisode } from '@/features/player/queue'
import { getKey, INFINITE } from '@/lib/queryKeys'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import {
    patchEpisode,
    podcastEpisodesKey,
    refreshEpisodeLists,
    updateCachedEpisode,
    updateEpisode,
    usePodcastEpisodes,
    withPlayedHistory,
} from './api'

// notifyOnChangeProps 'all': renderHook reads the result after the fact, so
// tracked-property re-renders would miss changes.
const newClient = () =>
    new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, notifyOnChangeProps: 'all' } } })

describe('updateCachedEpisode', () => {
    it('updates the episode in plain lists and in every page of paginated lists', () => {
        const queryClient = newClient()
        const plainKey = [...getKey('/api/v1/podcasts/{id}/episodes'), { params: { path: { id: 'podcast-1' } } }]
        queryClient.setQueryData(plainKey, [anEpisode({ episode_id: 'a' }), anEpisode({ episode_id: 'b' })])
        queryClient.setQueryData(podcastEpisodesKey('podcast-1', 'all'), {
            pages: [[anEpisode({ episode_id: 'a' })], [anEpisode({ episode_id: 'b' })]],
            pageParams: [undefined, '2026-01-01T00:00:00Z'],
        })

        updateCachedEpisode(queryClient, 'b', patchEpisode({ status: true }))

        const plain = queryClient.getQueryData<ReturnType<typeof anEpisode>[]>(plainKey)
        expect(plain?.map((e) => [e.podcastEpisode.episode_id, e.podcastEpisode.status])).toEqual([
            ['a', false],
            ['b', true],
        ])
        const paged = queryClient.getQueryData<{ pages: ReturnType<typeof anEpisode>[][] }>(
            podcastEpisodesKey('podcast-1', 'all'),
        )
        expect(paged?.pages.flat().map((e) => [e.podcastEpisode.episode_id, e.podcastEpisode.status])).toEqual([
            ['a', false],
            ['b', true],
        ])
    })
})

describe('withPlayedHistory', () => {
    it('records a first play to the end', () => {
        const played = withPlayedHistory(anEpisode({ episode_id: 'a', total_time: 600 }), 600)

        expect(played.podcastHistoryItem).toMatchObject({
            action: 'play',
            episode: 'a',
            position: 600,
            total: 600,
            started: 0,
        })
    })

    it('keeps the existing history and moves it to the end', () => {
        const episode = anEpisode(
            { episode_id: 'a' },
            {
                action: 'play',
                device: 'phone',
                episode: 'a',
                podcast: 'podcast-1',
                position: 30,
                started: 10,
                timestamp: '2026-01-01T00:00:00Z',
            },
        )

        expect(withPlayedHistory(episode, 600).podcastHistoryItem).toMatchObject({
            device: 'phone',
            started: 10,
            position: 600,
            total: 600,
        })
    })
})

describe('usePodcastEpisodes', () => {
    it('loads the next page from the date of the last episode, until a page is empty', async () => {
        const cursors: (string | null)[] = []
        server.use(
            http.get(`${API}/api/v1/podcasts/:id/episodes`, ({ request }) => {
                const cursor = new URL(request.url).searchParams.get('last_podcast_episode')
                cursors.push(cursor)
                if (cursor === null) {
                    return HttpResponse.json([
                        anEpisode({ episode_id: 'new', date_of_recording: '2026-02-01T00:00:00Z' }),
                    ])
                }
                if (cursor === '2026-02-01T00:00:00Z') {
                    return HttpResponse.json([
                        anEpisode({ episode_id: 'old', date_of_recording: '2026-01-01T00:00:00Z' }),
                    ])
                }
                return HttpResponse.json([])
            }),
        )
        const queryClient = newClient()
        const wrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        )
        const { result } = renderHook(() => usePodcastEpisodes('podcast-1', 'all'), { wrapper })

        await waitFor(() => expect(result.current.isSuccess).toBe(true))
        await result.current.fetchNextPage()
        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))
        await result.current.fetchNextPage()
        await waitFor(() => expect(result.current.hasNextPage).toBe(false))

        expect(result.current.data?.pages.flat().map((e) => e.podcastEpisode.episode_id)).toEqual(['new', 'old'])
        expect(cursors).toEqual([null, '2026-02-01T00:00:00Z', '2026-01-01T00:00:00Z'])
    })

    it('stops at the episodes without a date instead of starting over', async () => {
        server.use(
            http.get(`${API}/api/v1/podcasts/:id/episodes`, () =>
                HttpResponse.json([anEpisode({ episode_id: 'undated', date_of_recording: '' })]),
            ),
        )
        const queryClient = newClient()
        const wrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        )
        const { result } = renderHook(() => usePodcastEpisodes('podcast-1', 'all'), { wrapper })

        await waitFor(() => expect(result.current.isSuccess).toBe(true))
        expect(result.current.hasNextPage).toBe(false)
    })

    it('keeps its pages apart from a plain query of the same path', () => {
        expect(podcastEpisodesKey('podcast-1', 'all').at(-1)).toBe(INFINITE)
    })
})

describe('updateEpisode', () => {
    it('changes the episode in every cached list and in the player queue', () => {
        const queryClient = newClient()
        queryClient.setQueryData(podcastEpisodesKey('podcast-1', 'all'), {
            pages: [[anEpisode({ episode_id: 'a' })]],
            pageParams: [undefined],
        })
        cacheQueue(queryClient, [anEpisode({ episode_id: 'a' }), anEpisode({ episode_id: 'b' })])

        updateEpisode(queryClient, 'a', patchEpisode({ status: true, local_url: 'http://localhost:3000/a.mp3' }))

        const paged = queryClient.getQueryData<{ pages: ReturnType<typeof anEpisode>[][] }>(
            podcastEpisodesKey('podcast-1', 'all'),
        )
        expect(paged?.pages[0]?.[0]?.podcastEpisode.status).toBe(true)
        expect(getQueuedEpisode(queryClient, 'a')?.podcastEpisode.local_url).toBe('http://localhost:3000/a.mp3')
        expect(getQueuedEpisode(queryClient, 'b')?.podcastEpisode.local_url).toBe('http://localhost:3000/ep.mp3')
    })

    it('does not put episodes into the queue that are not queued', () => {
        const queryClient = newClient()
        updateEpisode(queryClient, 'a', patchEpisode({ status: true }))
        expect(getQueuedEpisode(queryClient, 'a')).toBeUndefined()
    })
})

describe('refreshEpisodeLists', () => {
    it('marks the library-wide episode lists stale and leaves the rest alone', async () => {
        const queryClient = newClient()
        const timeline = [...getKey('/api/v1/podcasts/timeline'), { params: { query: {} } }]
        const inbox = [...getKey('/api/v1/episodes/inbox'), INFINITE]
        const podcasts = getKey('/api/v1/podcasts')
        for (const key of [timeline, inbox, podcasts]) {
            queryClient.setQueryData(key, [])
        }

        await refreshEpisodeLists(queryClient)

        expect(queryClient.getQueryState(timeline)?.isInvalidated).toBe(true)
        expect(queryClient.getQueryState(inbox)?.isInvalidated).toBe(true)
        expect(queryClient.getQueryState(podcasts)?.isInvalidated).toBe(false)
    })
})
