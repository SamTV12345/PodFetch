import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../../test/api'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import type { Invite } from './inviteStatus'
import { UserAdminInvites } from './UserAdminInvites'

const invite = (id: string, overrides: Partial<Invite> = {}): Invite => ({
    id,
    role: 'user',
    explicitConsent: false,
    createdAt: '2026-01-01T00:00:00Z',
    expiresAt: '2999-01-01T00:00:00Z',
    ...overrides,
})

describe('UserAdminInvites', () => {
    it('deletes an invite from the list', async () => {
        const deleted: string[] = []
        server.use(
            apiGet('/api/v1/invites', [
                invite('open-invite'),
                invite('used-invite', { acceptedAt: '2026-01-02T00:00:00Z' }),
            ]),
            http.delete(`${API}/api/v1/invites/:id`, ({ params }) => {
                deleted.push(params.id as string)
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<UserAdminInvites />)

        const row = (await screen.findByText('open-invite')).closest('tr') as HTMLElement
        expect(screen.getByText('used-invite')).toBeInTheDocument()
        await userEvent.click(within(row).getByRole('button', { name: 'Delete' }))

        await waitFor(() => expect(screen.queryByText('open-invite')).not.toBeInTheDocument())
        expect(deleted).toEqual(['open-invite'])
    })
})
