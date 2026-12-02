import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aUser } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { UserManagementPage } from './ProfilePage'

describe('UserManagementPage', () => {
    it('saves the profile, keeping the password when it is left empty', async () => {
        const saved: unknown[] = []
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ username: 'alice', apiKey: 'old-key' })),
            http.put(`${API}/api/v1/users/:username`, async ({ request }) => {
                saved.push(await request.json())
                return HttpResponse.json({})
            }),
            http.get(`${API}/api/v1/cast/devices`, () => HttpResponse.json([])),
            http.get(`${API}/api/v1/gpodder/sync-groups`, () => HttpResponse.json({ groups: [], notSynchronized: [] })),
        )
        renderWithProviders(<UserManagementPage />)

        expect(await screen.findByLabelText('Username')).toHaveValue('alice')
        await userEvent.click(screen.getByRole('button', { name: 'Generate a new API key' }))
        const newKey = (screen.getByLabelText('API key') as HTMLInputElement).value
        expect(newKey).toMatch(/^[0-9a-f]{32}$/)
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(saved).toEqual([{ username: 'alice', apiKey: newKey }]))
    })
})
