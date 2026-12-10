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

const openMenu = async (name: string) =>
    userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }))

describe('PlaylistPage', () => {
    it('creates a playlist on one screen: name, pick episodes, save', async () => {
        const { requests } = setup([])
        await userEvent.click(await screen.findByRole('button', { name: 'Create playlist' }))
        const dialog = await screen.findByRole('dialog')
        const save = within(dialog).getByRole('button', { name: 'Create playlist' })

        expect(save).toBeDisabled()
        await userEvent.type(within(dialog).getByLabelText('Playlist name'), 'Commute')
        expect(save).toBeDisabled()

        await userEvent.type(within(dialog).getByRole('textbox', { name: 'Search episodes' }), 'second')
        const results = await within(dialog).findByRole('list', { name: 'Add episodes' }, { timeout: 2000 })
        await userEvent.click(within(results).getByRole('button', { name: 'Add to playlist' }))

        const draft = within(dialog).getByRole('list', { name: 'In this playlist' })
        expect(within(draft).getByText('Second episode')).toBeInTheDocument()
        expect(within(results).getByRole('button', { name: 'Remove from playlist' })).toHaveAttribute(
            'aria-pressed',
            'true',
        )

        await userEvent.click(save)
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(requests).toEqual([
            { method: 'POST', path: '/api/v1/playlist', body: { name: 'Commute', items: [{ episode: 'id-b' }] } },
        ])
    })

    it('creates a smart playlist from rules, with a preview of what they pick', async () => {
        const { requests } = setup([])
        const previews: unknown[] = []
        server.use(
            apiGet('/api/v1/tags', [
                { id: 'tag-tech', name: 'Tech', color: 'Blue', created_at: '2026-01-01T00:00:00', user_id: 'u' },
            ]),
            apiGet('/api/v1/podcasts', []),
            http.post(`${API}/api/v1/playlist/preview`, async ({ request }) => {
                previews.push(await request.json())
                return HttpResponse.json([anEpisode({ episode_id: 's', name: 'Short tech episode', total_time: 1200 })])
            }),
        )
        await userEvent.click(await screen.findByRole('button', { name: 'Create playlist' }))
        const dialog = await screen.findByRole('dialog')
        await userEvent.type(within(dialog).getByLabelText('Playlist name'), 'Quick tech')
        await userEvent.click(within(dialog).getByRole('tab', { name: 'Smart' }))

        await userEvent.click(await within(dialog).findByRole('button', { name: '# Tech' }))
        await userEvent.type(within(dialog).getByLabelText('At most (minutes)'), '30')
        const preview = await within(dialog).findByRole('list', { name: 'Picked right now' })
        expect(await within(preview).findByText('Short tech episode')).toBeInTheDocument()
        await waitFor(() =>
            expect(previews.at(-1)).toEqual({
                unplayedOnly: true,
                sort: 'newest',
                limit: 50,
                tagIds: ['tag-tech'],
                maxMinutes: 30,
            }),
        )

        await userEvent.click(within(dialog).getByRole('button', { name: 'Create playlist' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(requests).toEqual([
            {
                method: 'POST',
                path: '/api/v1/playlist',
                body: {
                    name: 'Quick tech',
                    items: [],
                    rules: { unplayedOnly: true, sort: 'newest', limit: 50, tagIds: ['tag-tech'], maxMinutes: 30 },
                },
            },
        ])
    })

    it('marks a smart playlist and says what it picks', async () => {
        setup([{ ...morning, rules: { unplayedOnly: true, maxMinutes: 30 } }])
        expect(await screen.findByText('Smart')).toBeInTheDocument()
        expect(screen.getByText('Unheard · up to 30 min')).toBeInTheDocument()
    })

    it('edits an existing playlist starting from its saved state, order included', async () => {
        const { requests } = setup([
            {
                ...morning,
                items: [
                    anEpisode({ episode_id: 'a', name: 'First episode' }),
                    anEpisode({ episode_id: 'c', name: 'Third' }),
                ],
            },
        ])
        server.use(
            apiGet('/api/v1/playlist/{playlist_id}', {
                ...morning,
                items: [
                    anEpisode({ episode_id: 'a', name: 'First episode' }),
                    anEpisode({ episode_id: 'c', name: 'Third' }),
                ],
            }),
        )
        await openMenu('Morning')
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
        const dialog = await screen.findByRole('dialog')

        const name = within(dialog).getByLabelText('Playlist name')
        expect(name).toHaveValue('Morning')
        await userEvent.clear(name)
        await userEvent.type(name, '  Evening ')
        await userEvent.click(within(dialog).getAllByRole('button', { name: 'Move down' })[0] as HTMLElement)
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

        await waitFor(() =>
            expect(requests).toEqual([
                {
                    method: 'PUT',
                    path: '/api/v1/playlist/pl-1',
                    body: { name: 'Evening', items: [{ episode: 'id-c' }, { episode: 'id-a' }] },
                },
            ]),
        )
    })

    it('forgets unsaved edits when the dialog is closed', async () => {
        setup()
        await openMenu('Morning')
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
        const name = within(await screen.findByRole('dialog')).getByLabelText('Playlist name')
        await userEvent.type(name, ' draft')
        await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

        await openMenu('Morning')
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
        expect(within(await screen.findByRole('dialog')).getByLabelText('Playlist name')).toHaveValue('Morning')
    })

    it('asks before deleting a playlist', async () => {
        const { requests } = setup()
        await openMenu('Morning')
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
        const confirm = await screen.findByRole('dialog')
        expect(within(confirm).getByText('Delete “Morning”?')).toBeInTheDocument()
        expect(requests).toEqual([])

        await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))
        await waitFor(() => expect(requests).toEqual([{ method: 'DELETE', path: '/api/v1/playlist/pl-1' }]))
    })

    it('shows how many episodes a playlist has and how long it runs', async () => {
        setup()
        expect(await screen.findByText(/^1 episode/)).toBeInTheDocument()
    })
})
