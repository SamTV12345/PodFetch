import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aConfig } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { AcceptInvite } from './AcceptInvite'
import { Login } from './Login'

afterEach(() => {
    localStorage.clear()
    sessionStorage.clear()
})

describe('Login', () => {
    it('signs in with basic auth and keeps the credentials when asked to remember', async () => {
        let body: unknown
        server.use(
            apiGet('/api/v1/sys/config', aConfig({ basicAuth: true })),
            http.post(`${API}/api/v1/login`, async ({ request }) => {
                body = await request.json()
                return HttpResponse.json({})
            }),
        )
        renderWithProviders(
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/" element={<p>Home</p>} />
            </Routes>,
            { route: '/login' },
        )

        await userEvent.type(await screen.findByLabelText('Username'), 'alice')
        await userEvent.type(screen.getByLabelText('Password'), 'se:cret')
        await userEvent.click(screen.getByRole('checkbox', { name: 'Remember account' }))
        await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

        expect(await screen.findByText('Home')).toBeInTheDocument()
        expect(body).toEqual({ username: 'alice', password: 'se:cret' })
        expect(localStorage.getItem('auth')).toBe(btoa('alice:se:cret'))
    })

    it('asks for the code when the account has two-factor login and keeps the session token', async () => {
        const bodies: unknown[] = []
        server.use(
            apiGet('/api/v1/sys/config', aConfig({ basicAuth: true })),
            http.post(`${API}/api/v1/login`, async ({ request }) => {
                const body = (await request.json()) as { totpCode?: string }
                bodies.push(body)
                return body.totpCode
                    ? HttpResponse.json({ sessionToken: 'session-1' })
                    : HttpResponse.json({ errorCode: 'TOTP_REQUIRED', arguments: {} }, { status: 401 })
            }),
        )
        renderWithProviders(
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/" element={<p>Home</p>} />
            </Routes>,
            { route: '/login' },
        )

        await userEvent.type(await screen.findByLabelText('Username'), 'alice')
        await userEvent.type(screen.getByLabelText('Password'), 'se:cret')
        await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        await userEvent.type(await screen.findByLabelText('Code from the authenticator app'), '123456')
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

        expect(await screen.findByText('Home')).toBeInTheDocument()
        expect(bodies[1]).toEqual({ username: 'alice', password: 'se:cret', totpCode: '123456' })
        expect(sessionStorage.getItem('auth')).toBe(btoa('alice:session-1'))
    })

    it('shows why signing in failed', async () => {
        server.use(
            apiGet('/api/v1/sys/config', aConfig({ basicAuth: true })),
            http.post(`${API}/api/v1/login`, () => HttpResponse.text('Unauthorized', { status: 401 })),
        )
        renderWithProviders(<Login />)

        await userEvent.type(await screen.findByLabelText('Username'), 'alice')
        await userEvent.type(screen.getByLabelText('Password'), 'wrong')
        await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

        expect(await screen.findByRole('alert')).toHaveTextContent('Error authenticating')
    })
})

describe('AcceptInvite', () => {
    const renderInvite = () =>
        renderWithProviders(
            <Routes>
                <Route path="/invite/:id" element={<AcceptInvite />} />
                <Route path="/" element={<p>Home</p>} />
            </Routes>,
            { route: '/invite/inv-1' },
        )

    it('creates the account the invite is for', async () => {
        let body: unknown
        server.use(
            http.get(`${API}/api/v1/invites/:id`, () =>
                HttpResponse.json({
                    id: 'inv-1',
                    role: 'user',
                    explicitConsent: false,
                    createdAt: '2026-01-01T00:00:00Z',
                    expiresAt: '2999-01-01T00:00:00Z',
                }),
            ),
            http.post(`${API}/api/v1/users/`, async ({ request }) => {
                body = await request.json()
                return HttpResponse.json({})
            }),
        )
        renderInvite()

        await userEvent.type(await screen.findByLabelText('Username'), 'bob')
        await userEvent.type(screen.getByLabelText('Password'), 'long-password')
        await userEvent.click(screen.getByRole('button', { name: 'Create' }))

        expect(await screen.findByText('Home')).toBeInTheDocument()
        expect(body).toEqual({ username: 'bob', password: 'long-password', inviteId: 'inv-1' })
    })

    it('says so when the invite does not exist', async () => {
        server.use(http.get(`${API}/api/v1/invites/:id`, () => new HttpResponse(null, { status: 404 })))
        renderInvite()
        expect(await screen.findByRole('alert')).toHaveTextContent('does not exist')
    })
})
