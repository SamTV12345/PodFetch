import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { getKey, INFINITE } from '@/lib/queryKeys'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import {
    patchEpisode,
    podcastEpisodesKey,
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
        queryClient.setQueryData(podcastEpisodesKey('podcast-1', false), {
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
            podcastEpisodesKey('podcast-1', false),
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
        const { result } = renderHook(() => usePodcastEpisodes('podcast-1', false), { wrapper })

        await waitFor(() => expect(result.current.isSuccess).toBe(true))
        await result.current.fetchNextPage()
        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))
        await result.current.fetchNextPage()
        await waitFor(() => expect(result.current.hasNextPage).toBe(false))

        expect(result.current.data?.pages.flat().map((e) => e.podcastEpisode.episode_id)).toEqual(['new', 'old'])
        expect(cursors).toEqual([null, '2026-02-01T00:00:00Z', '2026-01-01T00:00:00Z'])
    })

    it('keeps its pages apart from a plain query of the same path', () => {
        expect(podcastEpisodesKey('podcast-1', false).at(-1)).toBe(INFINITE)
    })
})

describe('updateEpisode', () => {
    it('changes the episode in the cache and in the player queue', async () => {
        const { default: useAudioPlayer } = await import('@/features/player/AudioPlayerSlice')
        const queryClient = newClient()
        queryClient.setQueryData(podcastEpisodesKey('podcast-1', false), {
            pages: [[anEpisode({ episode_id: 'a' })]],
            pageParams: [undefined],
        })
        useAudioPlayer.getState().setQueue([anEpisode({ episode_id: 'a' }), anEpisode({ episode_id: 'b' })])

        updateEpisode(queryClient, 'a', patchEpisode({ status: true, local_url: 'http://localhost:3000/a.mp3' }))

        const paged = queryClient.getQueryData<{ pages: ReturnType<typeof anEpisode>[][] }>(
            podcastEpisodesKey('podcast-1', false),
        )
        expect(paged?.pages[0]?.[0]?.podcastEpisode.status).toBe(true)
        const queue = useAudioPlayer.getState().queue
        expect(queue.map((e) => [e.podcastEpisode.episode_id, e.podcastEpisode.local_url])).toEqual([
            ['a', 'http://localhost:3000/a.mp3'],
            ['b', 'http://localhost:3000/ep.mp3'],
        ])
    })

    it('leaves the queue alone when the episode is not queued', async () => {
        const { default: useAudioPlayer } = await import('@/features/player/AudioPlayerSlice')
        const queue = [anEpisode({ episode_id: 'b' })]
        useAudioPlayer.getState().setQueue(queue)

        updateEpisode(newClient(), 'a', patchEpisode({ status: true }))

        expect(useAudioPlayer.getState().queue).toBe(queue)
    })
})
