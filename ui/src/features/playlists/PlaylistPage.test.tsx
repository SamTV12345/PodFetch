import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import type { components } from '../../../schema'
import { API, apiGet } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { PlaylistPage } from './PlaylistPage'

type Playlist = components['schemas']['PlaylistDto']
type PlaylistBody = components['schemas']['PlaylistDtoPost']

const morning: Playlist = {
    id: 'pl-1',
    name: 'Morning',
    items: [anEpisode({ episode_id: 'a', name: 'First episode' })],
}

const setup = (playlists: Playlist[] = [morning]) => {
    const requests: { method: string; path: string; body?: PlaylistBody }[] = []
    const record = async ({ request }: { request: Request }) => {
        const body = request.method === 'DELETE' ? undefined : ((await request.json()) as PlaylistBody)
        requests.push({ method: request.method, path: new URL(request.url).pathname, body })
        return HttpResponse.json({ ...morning, name: body?.name ?? morning.name })
    }
    server.use(
        apiGet('/api/v1/playlist', playlists),
        apiGet('/api/v1/playlist/{playlist_id}', morning),
        apiGet('/api/v1/podcasts/{podcast}/query', [
            anEpisode({ episode_id: 'b', name: 'Second episode' }).podcastEpisode,
        ]),
        http.post(`${API}/api/v1/playlist`, record),
        http.put(`${API}/api/v1/playlist/:id`, record),
        http.delete(`${API}/api/v1/playlist/:id`, record),
    )
    renderWithProviders(<PlaylistPage />)
    return { requests }
}

describe('PlaylistPage', () => {
    it('creates a playlist in three steps, each gated on its input', async () => {
        const { requests } = setup([])
        await userEvent.click(await screen.findByRole('button', { name: 'Create playlist' }))
        const dialog = await screen.findByRole('dialog')
        const next = within(dialog).getByRole('button', { name: 'Next' })

        expect(next).toBeDisabled()
        await userEvent.type(within(dialog).getByLabelText('Playlist name'), 'Commute')
        // Enter advances like Next does.
        await userEvent.keyboard('{Enter}')

        expect(within(dialog).getByRole('button', { name: 'Next' })).toBeDisabled()
        await userEvent.type(within(dialog).getByRole('textbox'), 'second')
        await userEvent.click(await within(dialog).findByText('Second episode', {}, { timeout: 2000 }))
        await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))

        expect(within(dialog).getByText('Commute')).toBeInTheDocument()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Create playlist' }))

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(requests).toEqual([
            { method: 'POST', path: '/api/v1/playlist', body: { name: 'Commute', items: [{ episode: 'id-b' }] } },
        ])
    })

    it('edits an existing playlist starting from its saved state', async () => {
        const { requests } = setup()
        await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
        const dialog = await screen.findByRole('dialog')

        const name = within(dialog).getByLabelText('Playlist name')
        expect(name).toHaveValue('Morning')
        await userEvent.clear(name)
        await userEvent.type(name, '  Evening ')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
        expect(within(dialog).getByText('First episode')).toBeInTheDocument()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
        await userEvent.click(within(dialog).getByRole('button', { name: 'Update playlist' }))

        await waitFor(() =>
            expect(requests).toEqual([
                {
                    method: 'PUT',
                    path: '/api/v1/playlist/pl-1',
                    body: { name: 'Evening', items: [{ episode: 'id-a' }] },
                },
            ]),
        )
    })

    it('forgets unsaved edits when the dialog is closed', async () => {
        setup()
        await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
        const name = within(await screen.findByRole('dialog')).getByLabelText('Playlist name')
        await userEvent.type(name, ' draft')
        await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

        await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
        expect(within(await screen.findByRole('dialog')).getByLabelText('Playlist name')).toHaveValue('Morning')
    })

    it('deletes a playlist', async () => {
        const { requests } = setup()
        await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
        await waitFor(() => expect(requests).toEqual([{ method: 'DELETE', path: '/api/v1/playlist/pl-1' }]))
    })
})
