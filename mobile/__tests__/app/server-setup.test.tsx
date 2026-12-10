import { createHash } from 'node:crypto'
import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import ServerSetupScreen from '@/app/server-setup'
import { useStore } from '@/store/store'
import { mockApi, requests, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'

jest.mock('expo-web-browser', () => ({
    ...jest.requireActual('expo-web-browser/build/WebBrowser.types'),
    openAuthSessionAsync: jest.fn(),
    maybeCompleteAuthSession: jest.fn(),
}))
jest.mock('expo-linking', () => ({ createURL: (path: string) => `podfetch://${path}` }))

const CONFIG = 'GET /api/v1/sys/config'
const oidcConfig = {
    authority: 'https://id.example/realms/podfetch',
    clientId: 'podfetch-app',
    jwksUri: '',
    redirectUri: '',
    refreshInterval: 60,
    scope: 'openid profile',
}
const config = (basicAuth: boolean, oidcConfigured: boolean) => ({
    basicAuth,
    oidcConfigured,
    oidcConfig: oidcConfigured ? oidcConfig : null,
})

const enterServer = async (url = 'pod.example:8000/') => {
    await fireEvent.changeText(screen.getByPlaceholderText('server-url-placeholder'), url)
    await fireEvent.press(screen.getByRole('button', { name: 'connect' }))
}

beforeEach(() => {
    useStore.getState().clearAuth()
    useStore.setState({ serverUrl: null, serverConfig: null })
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

describe('server address', () => {
    it('asks for an address before connecting', async () => {
        await renderWithProviders(<ServerSetupScreen />)

        await fireEvent.press(screen.getByRole('button', { name: 'connect' }))

        expect(await screen.findByText('server-url-required')).toBeOnTheScreen()
        expect(requests).toEqual([])
    })

    it('connects straight away to a server without login', async () => {
        mockApi({ [CONFIG]: { json: config(false, false) } })
        await renderWithProviders(<ServerSetupScreen />)

        await enterServer()

        await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(tabs)'))
        expect(requests[0].url).toBe('http://pod.example:8000/api/v1/sys/config')
        expect(useStore.getState()).toMatchObject({ serverUrl: 'http://pod.example:8000', authType: 'none' })
    })

    it('says so when there is no PodFetch server at the address', async () => {
        mockApi({ [CONFIG]: { status: 404, json: {} } })
        await renderWithProviders(<ServerSetupScreen />)

        await enterServer('https://example.com')

        expect(await screen.findByText('server-not-found')).toBeOnTheScreen()
        expect(useStore.getState().serverUrl).toBeNull()
        expect(router.replace).not.toHaveBeenCalled()
    })

    it('lets the user choose when the server offers both logins, and go back', async () => {
        mockApi({ [CONFIG]: { json: config(true, true) } })
        await renderWithProviders(<ServerSetupScreen />)
        await enterServer()

        expect(await screen.findByText('choose-auth-method')).toBeOnTheScreen()
        expect(screen.getByText('http://pod.example:8000')).toBeOnTheScreen()

        await fireEvent.press(screen.getByRole('button', { name: 'back' }))

        expect(screen.getByPlaceholderText('server-url-placeholder')).toBeOnTheScreen()
    })
})

describe('basic auth', () => {
    const toLogin = async () => {
        mockApi({ [CONFIG]: { json: config(true, false) } })
        await renderWithProviders(<ServerSetupScreen />)
        await enterServer('https://pod.example')
        await screen.findByPlaceholderText('username-placeholder')
    }

    const login = async (username: string, password: string) => {
        await fireEvent.changeText(screen.getByPlaceholderText('username-placeholder'), username)
        await fireEvent.changeText(screen.getByPlaceholderText('password-placeholder'), password)
        await fireEvent.press(screen.getByRole('button', { name: 'login' }))
    }

    it('logs in, stores the credentials and the api key from the profile', async () => {
        await toLogin()
        mockApi({
            'GET /api/v1/podcasts': { json: [] },
            'GET /api/v1/users/{username}': { json: { username: 'anna', role: 'user', apiKey: 'api-key-1' } },
        })

        await login('anna', 'geheim')

        await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(tabs)'))
        expect(useStore.getState()).toMatchObject({
            serverUrl: 'https://pod.example',
            authType: 'basic',
            basicAuthUsername: 'anna',
            basicAuthPassword: 'geheim',
            userApiKey: 'api-key-1',
        })
        expect(requestsTo('GET /api/v1/users/{username}')[0].path).toBe('/api/v1/users/anna')
    })

    it('asks for the code with two-factor login on and keeps the session token instead of the password', async () => {
        await toLogin()
        mockApi({
            'POST /api/v1/login': (request) =>
                (request.body as { totpCode?: string }).totpCode === '123456'
                    ? { json: { sessionToken: 'session-1' } }
                    : { status: 401, json: { errorCode: 'TOTP_REQUIRED', arguments: {} } },
            'GET /api/v1/podcasts': { json: [] },
            'GET /api/v1/users/{username}': { json: { username: 'anna', role: 'user', apiKey: 'api-key-1' } },
        })

        await login('anna', 'geheim')
        const code = await screen.findByPlaceholderText('123456')
        expect(screen.queryByText('auth-failed')).toBeNull()
        await fireEvent.changeText(code, '123456')
        await fireEvent.press(screen.getByRole('button', { name: 'login' }))

        await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(tabs)'))
        expect(requestsTo('POST /api/v1/login')[1].body).toEqual({
            username: 'anna',
            password: 'geheim',
            totpCode: '123456',
        })
        expect(useStore.getState().basicAuthPassword).toBe('session-1')
        expect(requestsTo('GET /api/v1/podcasts')[0].headers.get('Authorization')).toBe(
            `Basic ${btoa('anna:session-1')}`,
        )
    })

    it('says when the code is wrong', async () => {
        await toLogin()
        mockApi({
            'POST /api/v1/login': (request) =>
                (request.body as { totpCode?: string }).totpCode
                    ? { status: 401, json: { errorCode: 'TOTP_INVALID', arguments: {} } }
                    : { status: 401, json: { errorCode: 'TOTP_REQUIRED', arguments: {} } },
        })

        await login('anna', 'geheim')
        await fireEvent.changeText(await screen.findByPlaceholderText('123456'), '000000')
        await fireEvent.press(screen.getByRole('button', { name: 'login' }))

        expect(await screen.findByText('TOTP_INVALID')).toBeOnTheScreen()
        expect(useStore.getState().authType).toBe('none')
    })

    it('rejects wrong credentials and keeps the user on the login', async () => {
        await toLogin()
        mockApi({ 'GET /api/v1/podcasts': { status: 401, json: {} } })

        await login('anna', 'falsch')

        expect(await screen.findByText('auth-failed')).toBeOnTheScreen()
        expect(useStore.getState().authType).toBe('none')
        expect(router.replace).not.toHaveBeenCalled()
    })

    it('needs username and password', async () => {
        await toLogin()

        await login('anna', '   ')

        expect(await screen.findByText('auth-failed')).toBeOnTheScreen()
        expect(requestsTo('GET /api/v1/podcasts')).toEqual([])
    })

    it('hides the error again while typing', async () => {
        await toLogin()
        await login('', '')
        expect(await screen.findByText('auth-failed')).toBeOnTheScreen()

        await fireEvent.changeText(screen.getByPlaceholderText('username-placeholder'), 'a')

        expect(screen.queryByText('auth-failed')).toBeNull()
    })
})

describe('single sign-on', () => {
    const TOKEN = 'POST /realms/podfetch/protocol/openid-connect/token'

    const toSso = async () => {
        mockApi({ [CONFIG]: { json: config(false, true) } })
        await renderWithProviders(<ServerSetupScreen />)
        await enterServer('https://pod.example')
        await screen.findByRole('button', { name: 'login-with-sso' })
    }

    /** The identity provider sends the code back with the state it was given. */
    const providerAnswers = (query: Record<string, string>) =>
        jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementation(async (authUrl) => {
            const state = new URL(authUrl).searchParams.get('state') ?? ''
            return { type: 'success', url: `podfetch://auth/callback?${new URLSearchParams({ state, ...query })}` }
        })

    it('signs in through the browser with PKCE and keeps the tokens', async () => {
        providerAnswers({ code: 'auth-code' })
        mockApi({ [TOKEN]: { json: { access_token: 'access', refresh_token: 'refresh', expires_in: 300 } } })
        await toSso()

        await fireEvent.press(screen.getByRole('button', { name: 'login-with-sso' }))

        await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(tabs)'))
        const [authUrl, redirect] = jest.mocked(WebBrowser.openAuthSessionAsync).mock.calls[0]
        const params = new URL(authUrl).searchParams
        expect(authUrl).toMatch(/^https:\/\/id\.example\/realms\/podfetch\/protocol\/openid-connect\/auth\?/)
        expect(Object.fromEntries(params)).toMatchObject({
            client_id: 'podfetch-app',
            redirect_uri: 'podfetch://auth/callback',
            response_type: 'code',
            // offline_access is added so the app gets a refresh token
            scope: 'openid profile offline_access',
            code_challenge_method: 'S256',
        })
        expect(params.get('state')).toMatch(/^[A-Za-z0-9_-]{22}$/)
        expect(redirect).toBe('podfetch://auth/callback')
        const tokenRequest = new URLSearchParams(requestsTo(TOKEN)[0].body as string)
        expect(tokenRequest.get('code')).toBe('auth-code')
        // The verifier sent with the code matches the challenge sent to the provider.
        const verifier = tokenRequest.get('code_verifier') ?? ''
        expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
        expect(params.get('code_challenge')).toBe(createHash('sha256').update(verifier).digest('base64url'))
        expect(useStore.getState()).toMatchObject({
            serverUrl: 'https://pod.example',
            authType: 'oidc',
            oidcAccessToken: 'access',
            oidcRefreshToken: 'refresh',
        })
    })

    it('stays on the screen when the user closes the browser', async () => {
        jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValue({ type: WebBrowser.WebBrowserResultType.CANCEL })
        await toSso()

        await fireEvent.press(screen.getByRole('button', { name: 'login-with-sso' }))

        expect(await screen.findByText('oidc-failed')).toBeOnTheScreen()
        expect(requestsTo(TOKEN)).toEqual([])
        expect(useStore.getState().authType).toBe('none')
    })

    it('ignores a callback that belongs to another login', async () => {
        jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValue({
            type: WebBrowser.WebBrowserResultType.SUCCESS as never,
            url: 'podfetch://auth/callback?code=foreign&state=not-ours',
        } as never)
        await toSso()

        await fireEvent.press(screen.getByRole('button', { name: 'login-with-sso' }))

        expect(await screen.findByText('oidc-failed')).toBeOnTheScreen()
        expect(requestsTo(TOKEN)).toEqual([])
    })

    it('reports a code the identity provider does not accept', async () => {
        providerAnswers({ code: 'stale' })
        mockApi({ [TOKEN]: { status: 400, json: { error: 'invalid_grant' } } })
        await toSso()

        await fireEvent.press(screen.getByRole('button', { name: 'login-with-sso' }))

        expect(await screen.findByText('oidc-failed')).toBeOnTheScreen()
        expect(router.replace).not.toHaveBeenCalled()
    })
})
