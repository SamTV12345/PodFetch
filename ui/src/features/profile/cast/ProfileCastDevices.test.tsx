import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../../test/api'
import { aUser } from '../../../../test/fixtures'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import { ProfileCastDevices } from './ProfileCastDevices'

describe('ProfileCastDevices', () => {
    it('lists the devices and lets admins discover more', async () => {
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ role: 'admin', apiKey: 'key-123' })),
            http.get(`${API}/api/v1/cast/devices`, () =>
                HttpResponse.json([
                    { chromecast_uuid: 'c1', name: 'Kitchen', kind: 'chromecast_shared', ip: '10.0.0.5' },
                ]),
            ),
            http.post(`${API}/api/v1/cast/devices/discover`, () =>
                HttpResponse.json([
                    { uuid: 'd1', friendly_name: 'Bedroom', model: 'Nest', ip: '10.0.0.9', port: 8009 },
                ]),
            ),
        )
        renderWithProviders(<ProfileCastDevices />)

        expect(await screen.findByText('Kitchen')).toBeInTheDocument()
        await userEvent.click(await screen.findByRole('button', { name: 'Discover devices' }))
        expect(await screen.findByText('Bedroom')).toBeInTheDocument()
        expect(screen.getByText('10.0.0.9:8009')).toBeInTheDocument()

        await userEvent.click(screen.getByText('How to run an agent'))
        expect(screen.getByText(/--api-key key-123/)).toBeInTheDocument()
    })
})
