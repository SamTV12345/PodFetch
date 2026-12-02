import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { anEpisode, aPodcast } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { Timeline } from './TimelinePage'

describe('Timeline', () => {
    it('starts with the saved "favorites only" and asks again when a filter changes', async () => {
        const requests: URLSearchParams[] = []
        const episode = anEpisode({ episode_id: 'e1', name: 'Fresh episode' })
        server.use(
            apiGet('/api/v1/podcasts/filter', { ascending: true, only_favored: true, user_id: 'u1' }),
            http.get(`${API}/api/v1/podcasts/timeline`, ({ request }) => {
                requests.push(new URL(request.url).searchParams)
                return HttpResponse.json({
                    data: [{ podcast: aPodcast(), podcast_episode: episode.podcastEpisode, history: null }],
                    totalElements: 1,
                })
            }),
        )
        renderWithProviders(<Timeline />)

        expect(await screen.findByText('Fresh episode')).toBeInTheDocument()
        expect(requests[0]?.get('favoredOnly')).toBe('true')
        expect(screen.getByRole('switch', { name: 'Only favorite podcasts' })).toBeChecked()

        await userEvent.click(screen.getByRole('switch', { name: 'Not yet played' }))
        await waitFor(() => expect(requests.at(-1)?.get('notListened')).toBe('true'))
    })
})
