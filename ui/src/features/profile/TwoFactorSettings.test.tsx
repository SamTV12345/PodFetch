import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { setLogin } from '@/features/auth/loginStorage'
import { API, apiGet } from '../../../test/api'
import { aUser } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { TwoFactorSettings } from './TwoFactorSettings'

const status = (enabled: boolean, recoveryCodesLeft = 0) =>
    http.get(`${API}/api/v1/two-factor`, () => HttpResponse.json({ enabled, recoveryCodesLeft, available: true }))

afterEach(() => {
    localStorage.clear()
    sessionStorage.clear()
})

describe('TwoFactorSettings', () => {
    it('turns two-factor on and swaps the stored password for the session token', async () => {
        setLogin({ loginType: 'basic', rememberMe: true })
        localStorage.setItem('auth', btoa('alice:pw'))
        let enabledWith: unknown
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ username: 'alice' })),
            status(false),
            http.post(`${API}/api/v1/two-factor/setup`, () =>
                HttpResponse.json({ secret: 'ABCDEF', otpauthUrl: 'otpauth://totp/x', qrCodeSvg: '<svg/>' }),
            ),
            http.post(`${API}/api/v1/two-factor/enable`, async ({ request }) => {
                enabledWith = await request.json()
                return HttpResponse.json({ recoveryCodes: ['aaaaa-bbbbb', 'ccccc-ddddd'], sessionToken: 'token-1' })
            }),
        )
        renderWithProviders(<TwoFactorSettings />)

        await userEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
        const dialog = await screen.findByRole('dialog')
        expect(await within(dialog).findByText('ABCDEF')).toBeInTheDocument()
        await userEvent.type(within(dialog).getByLabelText('Code from the authenticator app'), '123456')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Turn on' }))

        const codes = await within(dialog).findByRole('list', { name: 'Recovery codes' })
        expect(
            within(codes)
                .getAllByRole('listitem')
                .map((item) => item.textContent),
        ).toEqual(['aaaaa-bbbbb', 'ccccc-ddddd'])
        expect(enabledWith).toEqual({ code: '123456' })
        expect(localStorage.getItem('auth')).toBe(btoa('alice:token-1'))
    })

    it('turns it off with password and code and goes back to the password', async () => {
        setLogin({ loginType: 'basic', rememberMe: false })
        sessionStorage.setItem('auth', btoa('alice:token-1'))
        let disabledWith: unknown
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ username: 'alice' })),
            status(true, 9),
            http.post(`${API}/api/v1/two-factor/disable`, async ({ request }) => {
                disabledWith = await request.json()
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<TwoFactorSettings />)

        expect(await screen.findByText('On. 9 recovery codes left.')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Turn off' }))
        const dialog = await screen.findByRole('dialog')
        await userEvent.type(within(dialog).getByLabelText('Password'), 'pw')
        await userEvent.type(within(dialog).getByLabelText('Code or recovery code'), 'aaaaa-bbbbb')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Turn off' }))

        await waitFor(() => expect(disabledWith).toEqual({ password: 'pw', code: 'aaaaa-bbbbb' }))
        await waitFor(() => expect(sessionStorage.getItem('auth')).toBe(btoa('alice:pw')))
    })

    it('stays hidden for accounts without a password', async () => {
        let asked = false
        server.use(
            http.get(`${API}/api/v1/two-factor`, () => {
                asked = true
                return HttpResponse.json({ enabled: false, recoveryCodesLeft: 0, available: false })
            }),
        )
        renderWithProviders(<TwoFactorSettings />)
        await waitFor(() => expect(asked).toBe(true))
        await new Promise((resolve) => setTimeout(resolve, 50))
        expect(screen.queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument()
        expect(screen.queryByText(/Off\./)).not.toBeInTheDocument()
    })
})
