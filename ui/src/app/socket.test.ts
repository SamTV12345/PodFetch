import { QueryClient } from '@tanstack/react-query'
import type { Socket } from 'socket.io-client'
import { beforeEach, describe, expect, it } from 'vitest'
import useCast from '@/features/player/CastSlice'
import { cacheQueue, getQueuedEpisode } from '@/features/player/queue'
import useOpmlImport from '@/features/podcasts/opmlImportSlice'
import { getKey } from '@/lib/queryKeys'
import { anEpisode, aPodcast } from '../../test/fixtures'
import { registerHandlers } from './socket'

/** A socket whose events the test fires by hand. */
const fakeSocket = () => {
    const handlers = new Map<string, (data: unknown) => void>()
    const socket = { on: (event: string, handler: (data: unknown) => void) => handlers.set(event, handler) }
    const emit = (event: string, data?: unknown) => {
        const handler = handlers.get(event)
        if (!handler) throw new Error(`no handler for ${event}`)
        handler(data)
    }
    return { socket: socket as unknown as Socket, emit }
}

let queryClient: QueryClient
let emit: ReturnType<typeof fakeSocket>['emit']

beforeEach(() => {
    queryClient = new QueryClient()
    const fake = fakeSocket()
    emit = fake.emit
    registerHandlers(fake.socket, queryClient)
})

describe('server events', () => {
    it('marks a downloaded episode as available, in the player queue too', () => {
        const queued = anEpisode({ episode_id: 'e1', status: false, local_url: '' })
        cacheQueue(queryClient, [queued])

        emit('offlineAvailable', {
            podcast_episode: { ...queued.podcastEpisode, local_url: 'http://localhost/e1.mp3' },
        })

        expect(getQueuedEpisode(queryClient, 'e1')?.podcastEpisode).toMatchObject({
            status: true,
            local_url: 'http://localhost/e1.mp3',
        })
    })

    it('adds a new podcast to the cached podcast list once', () => {
        const key = getKey('/api/v1/podcasts')
        queryClient.setQueryData([...key, {}], [aPodcast({ id: 'p1' })])

        emit('addedPodcast', { podcast: aPodcast({ id: 'p2', name: 'New' }) })
        emit('addedPodcast', { podcast: aPodcast({ id: 'p2', name: 'New' }) })

        expect(queryClient.getQueryData<{ id: string }[]>([...key, {}])?.map((p) => p.id)).toEqual(['p2', 'p1'])
    })

    it('refreshes the transcript queries of the affected episode only', async () => {
        const transcript = (id: string) => [
            'get',
            '/api/v1/podcasts/episodes/{id}/transcript',
            { params: { path: { id } } },
        ]
        queryClient.setQueryData(transcript('e1'), 'old')
        queryClient.setQueryData(transcript('e2'), 'old')

        emit('transcriptionStatus', { episode_id: 'e1', status: 'done' })

        expect(queryClient.getQueryState(transcript('e1'))?.isInvalidated).toBe(true)
        expect(queryClient.getQueryState(transcript('e2'))?.isInvalidated).toBe(false)
    })

    it('counts OPML imports and collects their errors', () => {
        useOpmlImport.setState({ progress: [], messages: [] })

        emit('opmlAdded')
        emit('opmlError', { message: 'bad feed' })

        expect(useOpmlImport.getState()).toMatchObject({ progress: [true, false], messages: ['bad feed'] })
    })

    it('ends the active cast session when the server ends it', () => {
        useCast.getState().setActiveSession({
            sessionId: 's1',
            chromecastUuid: 'c1',
            deviceName: 'Kitchen',
            episodeId: '1',
            state: 'playing',
            positionSecs: 0,
            volume: 1,
            durationSecs: 60,
        })

        emit('cast:status', { status: { session_id: 's1', state: 'paused', position_secs: 12, volume: 0.5, at: '' } })
        expect(useCast.getState().activeSession).toMatchObject({ state: 'paused', positionSecs: 12 })

        emit('cast:ended', { session_id: 's1', reason: 'finished' })
        expect(useCast.getState().activeSession).toBeUndefined()
    })
})
