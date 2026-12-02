import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aPodcast } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { GPodderIntegration } from './GPodderIntegration'

describe('GPodderIntegration', () => {
    it('subscribes to a podcast from a GPodder device, which then leaves the list', async () => {
        let added: unknown
        server.use(
            apiGet('/api/v1/podcasts/available/gpodder', [
                { device: 'phone', podcast: 'https://a.example/feed' },
                { device: 'phone', podcast: 'https://b.example/feed' },
            ]),
            http.post(`${API}/api/v1/podcasts/feed`, async ({ request }) => {
                added = await request.json()
                return HttpResponse.json(aPodcast({ id: 'p9', name: 'A' }))
            }),
        )
        renderWithProviders(<GPodderIntegration />)

        expect(await screen.findByText('https://a.example/feed')).toBeInTheDocument()
        await userEvent.click(screen.getAllByRole('button', { name: 'Add' })[0] as HTMLElement)

        await waitFor(() => expect(screen.queryByText('https://a.example/feed')).not.toBeInTheDocument())
        expect(added).toEqual({ rssFeedUrl: 'https://a.example/feed' })
        expect(screen.getByText('https://b.example/feed')).toBeInTheDocument()
    })
})
