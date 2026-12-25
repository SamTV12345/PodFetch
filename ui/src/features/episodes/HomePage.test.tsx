import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type { components } from '../../../schema'
import { API, apiGet } from '../../../test/api'
import { anEpisode, aPodcast, aUser } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { Homepage } from './HomePage'

type LastWatched = components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']

const started = (n: number): LastWatched => ({
    podcastEpisode: anEpisode({ episode_id: `s${n}`, name: `Started ${n}` }).podcastEpisode,
    podcast: aPodcast(),
    episode: {
        podcast: 'http://example.com/feed.xml',
        episode: `http://example.com/s${n}.mp3`,
        timestamp: `2026-05-01T12:00:${60 - n}`,
        action: 'play',
        position: 300,
        total: 600,
        device: 'webview',
    },
})

describe('Homepage', () => {
    const asked: Record<string, string>[] = []
    const answerWith = (items: LastWatched[]) =>
        server.use(
            http.get(`${API}/api/v1/podcasts/episode/lastwatched`, ({ request }) => {
                const query = Object.fromEntries(new URL(request.url).searchParams)
                asked.push(query)
                const rest = items.filter(
                    (item) => !query.lastTimestamp || item.episode.timestamp < query.lastTimestamp,
                )
                return HttpResponse.json(rest.slice(0, Number(query.limit)))
            }),
        )

    beforeEach(() => {
        asked.length = 0
        server.use(
            apiGet('/api/v1/users/{username}', aUser()),
            apiGet('/api/v1/podcasts/timeline', { data: [], totalElements: 0 }),
            apiGet('/api/v1/episodes/waiting-list', []),
        )
    })

    it('continues with the started episodes, one page at a time', async () => {
        answerWith(Array.from({ length: 14 }, (_, i) => started(i + 1)))
        renderWithProviders(<Homepage />)

        expect(await screen.findByText('Started 12')).toBeInTheDocument()
        expect(screen.queryByText('Started 13')).not.toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Show more' }))

        expect(await screen.findByText('Started 14')).toBeInTheDocument()
        expect(screen.getByText('Started 1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
        expect(asked).toEqual([
            { inProgress: 'true', limit: '12' },
            { inProgress: 'true', limit: '12', lastTimestamp: '2026-05-01T12:00:48' },
        ])
    })

    it('leaves the section out when nothing was started', async () => {
        answerWith([])
        renderWithProviders(<Homepage />)

        await waitFor(() => expect(asked).toHaveLength(1))
        await waitFor(() => expect(screen.queryByText('Continue listening')).not.toBeInTheDocument())
    })
})
