import { afterEach, describe, expect, it, vi } from 'vitest'
import { aConfig } from '../../../test/fixtures'
import { completeOidcLogin, keepTokenFresh, OidcLoginError, planAuth, readBasicCredentials } from './bootstrap'
import { OIDC_STATE_KEY, type OidcConfig, PKCE_VERIFIER_KEY } from './oidc'

const oidc: OidcConfig = {
    authority: 'https://id.example.com',
    authorizationEndpoint: 'https://id.example.com/authorize',
    tokenEndpoint: 'https://id.example.com/token',
    clientId: 'podfetch',
    redirectUri: 'https://podfetch.example.com/ui/',
    scope: 'openid',
    jwksUri: 'https://id.example.com/jwks.json',
    refreshInterval: 60_000,
}
const oidcConfig = aConfig({ oidcConfigured: true, oidcConfig: oidc, basicAuth: false })
const basicConfig = aConfig({ oidcConfigured: false, basicAuth: true })
const at = (pathname: string, search = '') => ({ pathname, search })

const tokenResponse = (body: object, init: ResponseInit = {}) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init })

afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    sessionStorage.clear()
})

describe('planAuth', () => {
    it('does nothing without a config or on invite pages', () => {
        expect(planAuth(undefined, at('/ui/'))).toEqual({ kind: 'none' })
        expect(planAuth(oidcConfig, at('/ui/invite/abc'))).toEqual({ kind: 'none' })
        expect(planAuth(basicConfig, at('/ui/invite/abc'))).toEqual({ kind: 'none' })
    })

    it('starts the OIDC login everywhere but on the login page', () => {
        expect(planAuth(oidcConfig, at('/ui/podcasts'))).toEqual({ kind: 'oidc-login', oidc })
        expect(planAuth(oidcConfig, at('/ui/login/'))).toEqual({ kind: 'none' })
    })

    it('handles a callback on any page, the login page included', () => {
        expect(planAuth(oidcConfig, at('/ui/login', '?code=c1&state=s1'))).toEqual({
            kind: 'oidc-callback',
            oidc,
            code: 'c1',
            state: 's1',
        })
    })

    it('turns a provider error into a message', () => {
        const plan = planAuth(oidcConfig, at('/ui/', '?error=access_denied&error_description=nope'))
        expect(plan.kind).toBe('oidc-error')
        expect(plan.kind === 'oidc-error' && plan.message).toContain('access_denied: nope')
    })

    it('checks basic auth outside the login page', () => {
        expect(planAuth(basicConfig, at('/ui/'))).toEqual({ kind: 'basic' })
        expect(planAuth(basicConfig, at('/ui/login'))).toEqual({ kind: 'none' })
        expect(planAuth(aConfig({ oidcConfigured: false, basicAuth: false }), at('/ui/'))).toEqual({ kind: 'none' })
    })
})

describe('completeOidcLogin', () => {
    const startedLogin = () => {
        sessionStorage.setItem(OIDC_STATE_KEY, 's1')
        sessionStorage.setItem(PKCE_VERIFIER_KEY, 'verifier')
    }

    it('trades the code for tokens, sending the stored verifier', async () => {
        startedLogin()
        const fetchMock = vi.fn().mockResolvedValue(tokenResponse({ id_token: 'id', refresh_token: 'r' }))
        vi.stubGlobal('fetch', fetchMock)

        await expect(completeOidcLogin(oidc, { code: 'c1', state: 's1' })).resolves.toEqual({
            idToken: 'id',
            refreshToken: 'r',
        })
        const body = fetchMock.mock.calls[0]?.[1]?.body as URLSearchParams
        expect(body.get('code')).toBe('c1')
        expect(body.get('code_verifier')).toBe('verifier')
        expect(sessionStorage.getItem(OIDC_STATE_KEY)).toBeNull()
        expect(sessionStorage.getItem(PKCE_VERIFIER_KEY)).toBeNull()
    })

    it('rejects a callback with a foreign state without calling the provider', async () => {
        startedLogin()
        const fetchMock = vi.fn()
        vi.stubGlobal('fetch', fetchMock)

        await expect(completeOidcLogin(oidc, { code: 'c1', state: 'other' })).rejects.toBeInstanceOf(OidcLoginError)
        expect(fetchMock).not.toHaveBeenCalled()
        expect(sessionStorage.getItem(PKCE_VERIFIER_KEY)).toBeNull()
    })

    it('fails on token endpoint errors and responses without an id token', async () => {
        startedLogin()
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(tokenResponse({}, { status: 400, statusText: 'Bad Request' })))
        await expect(completeOidcLogin(oidc, { code: 'c1', state: 's1' })).rejects.toThrow('400 Bad Request')

        startedLogin()
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(tokenResponse({ access_token: 'a' })))
        await expect(completeOidcLogin(oidc, { code: 'c1', state: 's1' })).rejects.toThrow('no id_token')

        startedLogin()
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
        await expect(completeOidcLogin(oidc, { code: 'c1', state: 's1' })).rejects.toThrow('offline')
    })
})

describe('keepTokenFresh', () => {
    it('refreshes on the interval, follows rotated refresh tokens and stops when asked', async () => {
        vi.useFakeTimers()
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(tokenResponse({ id_token: 'id-2', refresh_token: 'r-2' }))
            .mockResolvedValueOnce(tokenResponse({}, { status: 500 }))
            .mockResolvedValueOnce(tokenResponse({ id_token: 'id-3' }))
        vi.stubGlobal('fetch', fetchMock)
        const onIdToken = vi.fn()

        const stop = keepTokenFresh(oidc, 'r-1', onIdToken)
        await vi.advanceTimersByTimeAsync(oidc.refreshInterval * 3)
        stop()
        await vi.advanceTimersByTimeAsync(oidc.refreshInterval * 3)

        const sentRefreshTokens = fetchMock.mock.calls.map(([, init]) =>
            (init as RequestInit).body instanceof URLSearchParams
                ? ((init as RequestInit).body as URLSearchParams).get('refresh_token')
                : null,
        )
        expect(sentRefreshTokens).toEqual(['r-1', 'r-2', 'r-2'])
        expect(onIdToken.mock.calls).toEqual([['id-2'], ['id-3']])
    })
})

describe('readBasicCredentials', () => {
    it('splits at the first colon, so passwords may contain colons', () => {
        expect(readBasicCredentials(btoa('admin:se:cret'))).toEqual({ username: 'admin', password: 'se:cret' })
    })

    it('rejects missing, malformed and username-less values', () => {
        expect(readBasicCredentials(null)).toBeNull()
        expect(readBasicCredentials('%%%')).toBeNull()
        expect(readBasicCredentials(btoa('no-colon'))).toBeNull()
        expect(readBasicCredentials(btoa(':password'))).toBeNull()
    })
})
