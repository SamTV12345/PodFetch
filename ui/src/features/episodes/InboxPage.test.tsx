import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { InboxPage } from './InboxPage'

describe('InboxPage', () => {
    it('removes a dismissed episode from the inbox', async () => {
        const triaged: { id: string; status: string }[] = []
        server.use(
            http.get(`${API}/api/v1/episodes/inbox`, () =>
                HttpResponse.json([
                    anEpisode({ episode_id: 'a', id: 'id-a', name: 'First episode' }),
                    anEpisode({ episode_id: 'b', id: 'id-b', name: 'Second episode' }),
                ]),
            ),
            http.put(`${API}/api/v1/episodes/:id/triage`, async ({ params, request }) => {
                const body = (await request.json()) as { status: string }
                triaged.push({ id: params.id as string, status: body.status })
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<InboxPage />)

        expect(await screen.findByText('First episode')).toBeInTheDocument()
        const [dismissFirst] = screen.getAllByRole('button', { name: 'Not interesting' })
        await userEvent.click(dismissFirst as HTMLElement)

        await waitFor(() => expect(screen.queryByText('First episode')).not.toBeInTheDocument())
        expect(screen.getByText('Second episode')).toBeInTheDocument()
        expect(triaged).toEqual([{ id: 'id-a', status: 'dismissed' }])
    })

    it('says so when the inbox is empty', async () => {
        server.use(http.get(`${API}/api/v1/episodes/inbox`, () => HttpResponse.json([])))
        renderWithProviders(<InboxPage />)

        expect(await screen.findByText(/Your inbox is empty/)).toBeInTheDocument()
    })
})
