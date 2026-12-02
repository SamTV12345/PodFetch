import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../../test/api'
import { aUser } from '../../../../test/fixtures'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import { MopidyIntegration } from './MopidyIntegration'

describe('MopidyIntegration', () => {
    it('lets admins test and add a server, which then shows in the list', async () => {
        const servers: { id: string; name: string; url: string; kind: string }[] = []
        const added: unknown[] = []
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ role: 'admin' })),
            http.get(`${API}/api/v1/mopidy/servers`, () => HttpResponse.json(servers)),
            http.post(`${API}/api/v1/mopidy/servers/test`, () =>
                HttpResponse.json({ reachable: true, version: '3.4' }),
            ),
            http.post(`${API}/api/v1/mopidy/servers`, async ({ request }) => {
                const body = (await request.json()) as { name: string; url: string; shared: boolean }
                added.push(body)
                servers.push({ id: 's1', name: body.name, url: body.url, kind: 'mopidy_shared' })
                return HttpResponse.json(servers[0])
            }),
        )
        renderWithProviders(<MopidyIntegration />)

        expect(await screen.findByText('No Mopidy servers configured yet.', { exact: false })).toBeInTheDocument()
        await userEvent.type(await screen.findByLabelText('Name'), 'Kitchen')
        await userEvent.type(screen.getByLabelText('Server URL'), 'http://mopidy.local:6680')
        await userEvent.click(screen.getByRole('button', { name: 'Add server' }))

        await waitFor(() => expect(added).toEqual([{ name: 'Kitchen', url: 'http://mopidy.local:6680', shared: true }]))
        expect(await screen.findByRole('cell', { name: 'Kitchen' })).toBeInTheDocument()
        expect(screen.getByLabelText('Name')).toHaveValue('')
    })

    it('shows the servers without the form to non-admins', async () => {
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ role: 'user' })),
            http.get(`${API}/api/v1/mopidy/servers`, () =>
                HttpResponse.json([{ id: 's1', name: 'Kitchen', url: 'http://k', kind: 'mopidy_personal' }]),
            ),
        )
        renderWithProviders(<MopidyIntegration />)

        expect(await screen.findByRole('cell', { name: 'Kitchen' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Add server' })).not.toBeInTheDocument()
    })
})
