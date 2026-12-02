import { screen, waitFor } from '@testing-library/react'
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
})
