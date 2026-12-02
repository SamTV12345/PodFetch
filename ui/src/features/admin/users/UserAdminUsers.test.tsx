import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../../test/api'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import { UserAdminUsers } from './UserAdminUsers'

const users = [
    { id: '1', username: 'alice', role: 'admin', createdAt: '2026-01-01T00:00:00Z', explicitConsent: true },
    { id: '2', username: 'bob', role: 'user', createdAt: '2026-02-01T00:00:00Z', explicitConsent: false },
]

describe('UserAdminUsers', () => {
    it('lists the users from the API', async () => {
        server.use(apiGet('/api/v1/users', users))
        renderWithProviders(<UserAdminUsers />)

        expect(await screen.findByRole('cell', { name: 'alice' })).toBeInTheDocument()
        expect(screen.getByRole('cell', { name: 'bob' })).toBeInTheDocument()
    })

    it('removes a deleted user from the list', async () => {
        let deleted: string | undefined
        server.use(
            apiGet('/api/v1/users', users),
            http.delete(`${API}/api/v1/users/:username`, ({ params }) => {
                deleted = params.username as string
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<UserAdminUsers />)

        const bobRow = (await screen.findByRole('cell', { name: 'bob' })).closest('tr') as HTMLElement
        await userEvent.click(within(bobRow).getByRole('button', { name: 'Delete' }))

        await waitFor(() => expect(screen.queryByRole('cell', { name: 'bob' })).not.toBeInTheDocument())
        expect(deleted).toBe('bob')
        expect(screen.getByRole('cell', { name: 'alice' })).toBeInTheDocument()
    })

    it('changes a role, and the next opening starts from the saved role', async () => {
        let body: unknown
        server.use(
            apiGet('/api/v1/users', users),
            http.put(`${API}/api/v1/users/:username/role`, async ({ request }) => {
                body = await request.json()
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<UserAdminUsers />)

        await userEvent.click(await screen.findByRole('button', { name: 'Change role for user bob' }))
        const dialog = await screen.findByRole('dialog')
        await userEvent.click(within(dialog).getByRole('switch'))
        await userEvent.click(within(dialog).getByRole('button', { name: 'Change role' }))

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(body).toEqual({ role: 'user', explicitConsent: true })

        await userEvent.click(screen.getByRole('button', { name: 'Change role for user bob' }))
        expect(within(await screen.findByRole('dialog')).getByRole('switch')).toBeChecked()
    })

    it('tells non-admins they have no access', async () => {
        server.use(http.get(`${API}/api/v1/users`, () => new HttpResponse(null, { status: 403 })))
        renderWithProviders(<UserAdminUsers />)

        expect(await screen.findByText('You are not an admin')).toBeInTheDocument()
    })
})
