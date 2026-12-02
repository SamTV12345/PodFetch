import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { apiGet } from '../../../test/api'
import { aConfig, aUser } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { UserMenu } from './UserMenu'

const openMenu = async () => {
    renderWithProviders(<UserMenu />)
    await userEvent.click(await screen.findByRole('button'))
}

describe('UserMenu', () => {
    it('shows the signed-in user as an avatar named after them', async () => {
        server.use(
            apiGet('/api/v1/sys/config', aConfig()),
            apiGet('/api/v1/users/{username}', aUser({ username: 'alice' })),
        )
        renderWithProviders(<UserMenu />)

        const trigger = await screen.findByRole('button', { name: /alice/ })
        expect(trigger).toHaveTextContent('a')
    })

    it('offers administration only to admins', async () => {
        server.use(
            apiGet('/api/v1/sys/config', aConfig()),
            apiGet('/api/v1/users/{username}', aUser({ role: 'admin' })),
        )
        await openMenu()

        expect(await screen.findByRole('menuitem', { name: 'Profile' })).toBeInTheDocument()
        expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
        expect(screen.getByRole('menuitem', { name: 'System information' })).toBeInTheDocument()
        expect(screen.getByRole('menuitem', { name: 'User Administration' })).toBeInTheDocument()
    })

    it('shows a regular user only their profile', async () => {
        server.use(apiGet('/api/v1/sys/config', aConfig()), apiGet('/api/v1/users/{username}', aUser({ role: 'user' })))
        await openMenu()

        expect(await screen.findByRole('menuitem', { name: 'Profile' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Settings' })).not.toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'User Administration' })).not.toBeInTheDocument()
    })

    it('offers logout only when a login is configured', async () => {
        server.use(
            apiGet('/api/v1/sys/config', aConfig({ basicAuth: true })),
            apiGet('/api/v1/users/{username}', aUser()),
        )
        await openMenu()

        expect(await screen.findByRole('menuitem', { name: 'Log Out' })).toBeInTheDocument()
    })
})
