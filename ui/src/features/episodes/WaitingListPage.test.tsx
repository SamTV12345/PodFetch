import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { WaitingListPage } from './WaitingListPage'

describe('WaitingListPage', () => {
    it('archives an episode: it leaves the list', async () => {
        let triaged: unknown
        server.use(
            apiGet('/api/v1/episodes/waiting-list', [
                anEpisode({ id: '1', episode_id: 'a', name: 'Keep me' }),
                anEpisode({ id: '2', episode_id: 'b', name: 'Archive me' }),
            ]),
            http.put(`${API}/api/v1/episodes/:id/triage`, async ({ params, request }) => {
                triaged = { id: params.id, ...((await request.json()) as object) }
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<WaitingListPage />)

        await screen.findByText('Archive me')
        const archiveButtons = screen.getAllByRole('button', { name: 'Move to archive' })
        await userEvent.click(archiveButtons[1] as HTMLElement)

        await waitFor(() => expect(screen.queryByText('Archive me')).not.toBeInTheDocument())
        expect(triaged).toEqual({ id: '2', status: 'archived' })
        expect(screen.getByText('Keep me')).toBeInTheDocument()
    })

    const names = () => screen.getAllByText(/^Episode [A-C]$/).map((name) => name.textContent)

    it('keeps the order the user chose, shows what is left to hear, and can be cleared', async () => {
        let waiting = ['A', 'B', 'C'].map((key) =>
            anEpisode({ id: key, episode_id: key, name: `Episode ${key}`, total_time: 3600 }),
        )
        const orders: string[][] = []
        server.use(
            http.get(`${API}/api/v1/episodes/waiting-list`, () => HttpResponse.json(waiting)),
            http.put(`${API}/api/v1/episodes/waiting-list`, async ({ request }) => {
                orders.push(((await request.json()) as { episodeIds: string[] }).episodeIds)
                return new HttpResponse(null, { status: 200 })
            }),
            http.post(`${API}/api/v1/episodes/waiting-list/clear`, () => {
                waiting = []
                return HttpResponse.json({ dismissed: 3 })
            }),
        )
        renderWithProviders(<WaitingListPage />)
        expect(await screen.findByText('3 episodes · 3 h 00 min left')).toBeInTheDocument()

        await userEvent.click(screen.getAllByRole('button', { name: 'Move up' })[2] as HTMLElement)
        await waitFor(() => expect(names()).toEqual(['Episode A', 'Episode C', 'Episode B']))
        await userEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0] as HTMLElement)
        await waitFor(() =>
            expect(orders).toEqual([
                ['A', 'C', 'B'],
                ['C', 'A', 'B'],
            ]),
        )
        expect(names()).toEqual(['Episode C', 'Episode A', 'Episode B'])

        await userEvent.click(screen.getByRole('button', { name: 'Clear waiting list' }))
        await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear waiting list' }))
        expect(await screen.findByText('Nothing queued yet')).toBeInTheDocument()
    })

    it('goes back to the stored order when the new one could not be saved', async () => {
        server.use(
            apiGet('/api/v1/episodes/waiting-list', [
                anEpisode({ id: 'A', episode_id: 'A', name: 'Episode A' }),
                anEpisode({ id: 'B', episode_id: 'B', name: 'Episode B' }),
            ]),
            http.put(`${API}/api/v1/episodes/waiting-list`, () => new HttpResponse(null, { status: 500 })),
        )
        renderWithProviders(<WaitingListPage />)
        await screen.findByText('Episode A')

        await userEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0] as HTMLElement)

        await waitFor(() => expect(names()).toEqual(['Episode A', 'Episode B']))
    })
})
