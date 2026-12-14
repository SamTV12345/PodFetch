import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aUser } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { UserManagementPage } from './ProfilePage'

const otherEndpoints = () => [
    http.get(`${API}/api/v1/cast/devices`, () => HttpResponse.json([])),
    http.get(`${API}/api/v1/gpodder/sync-groups`, () => HttpResponse.json({ groups: [], notSynchronized: [] })),
]

describe('UserManagementPage', () => {
    afterEach(() => {
        Reflect.deleteProperty(crypto, 'randomUUID')
    })

    it('saves the profile, keeping the password when it is left empty', async () => {
        const saved: unknown[] = []
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ username: 'alice', apiKey: 'old-key' })),
            http.put(`${API}/api/v1/users/:username`, async ({ request }) => {
                saved.push(await request.json())
                return HttpResponse.json({})
            }),
            ...otherEndpoints(),
        )
        renderWithProviders(<UserManagementPage />)

        expect(await screen.findByLabelText('Username')).toHaveValue('alice')
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(saved).toEqual([{ username: 'alice', apiKey: 'old-key' }]))
    })

    it('shows the API key the server made, which works over plain http too', async () => {
        // Browsers only offer crypto.randomUUID on https and localhost (#2471).
        Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
        let regenerated = 0
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ username: 'alice', apiKey: 'old-key' })),
            http.post(`${API}/api/v1/users/me/api-key`, () => {
                regenerated += 1
                return HttpResponse.json(aUser({ username: 'alice', apiKey: 'key-from-server' }))
            }),
            ...otherEndpoints(),
        )
        renderWithProviders(<UserManagementPage />)
        expect(await screen.findByLabelText('API key')).toHaveValue('old-key')

        await userEvent.click(screen.getByRole('button', { name: 'Generate a new API key' }))

        await waitFor(() => expect(screen.getByLabelText('API key')).toHaveValue('key-from-server'))
        expect(regenerated).toBe(1)
    })
})
