import i18n from '@/language/i18n'
import type { components } from '../../../schema'
import {
    exchangeCode,
    isExpectedState,
    OIDC_STATE_KEY,
    type OidcConfig,
    PKCE_VERIFIER_KEY,
    readCallback,
    refreshTokens,
    type TokenResponse,
} from './oidc'

type Config = components['schemas']['ConfigModel']

/** What has to happen for authentication before the app renders. */
export type AuthPlan =
    | { kind: 'none' }
    | { kind: 'oidc-login'; oidc: OidcConfig }
    | { kind: 'oidc-callback'; oidc: OidcConfig; code: string; state: string | null }
    | { kind: 'oidc-error'; message: string }
    | { kind: 'basic' }

const isLoginPage = (pathname: string) => pathname.replace(/\/+$/, '').endsWith('login')
const isInvitePage = (pathname: string) => pathname.includes('/invite/')

export const planAuth = (config: Config | undefined, location: Pick<Location, 'pathname' | 'search'>): AuthPlan => {
    if (!config || isInvitePage(location.pathname)) {
        return { kind: 'none' }
    }
    const onLoginPage = isLoginPage(location.pathname)
    const oidc = config.oidcConfigured ? config.oidcConfig : undefined

    if (oidc) {
        // The provider may redirect to any page, including the login page (the
        // redirect URI the docs used to recommend), so look at the callback first.
        const callback = readCallback(location.search)
        switch (callback.kind) {
            case 'error':
                return {
                    kind: 'oidc-error',
                    message: i18n.t('oidc-login-error', {
                        status: callback.description ? `${callback.error}: ${callback.description}` : callback.error,
                    }),
                }
            case 'code':
                return { kind: 'oidc-callback', oidc, code: callback.code, state: callback.state }
            case 'none':
                return onLoginPage ? { kind: 'none' } : { kind: 'oidc-login', oidc }
        }
    }
    return config.basicAuth && !onLoginPage ? { kind: 'basic' } : { kind: 'none' }
}

/** A login that failed in a way the user should see on the login page. */
export class OidcLoginError extends Error {
    override name = 'OidcLoginError'
}

type Tokens = { idToken: string; refreshToken?: string }

/**
 * Trades the callback's authorization code for tokens. Checks the state the
 * login started with and uses up the stored state and PKCE verifier either way.
 */
export const completeOidcLogin = async (
    oidc: OidcConfig,
    callback: { code: string; state: string | null },
    storage: Storage = sessionStorage,
): Promise<Tokens> => {
    const expectedState = storage.getItem(OIDC_STATE_KEY)
    const codeVerifier = storage.getItem(PKCE_VERIFIER_KEY) ?? ''
    storage.removeItem(OIDC_STATE_KEY)
    storage.removeItem(PKCE_VERIFIER_KEY)

    if (!isExpectedState(callback.state, expectedState)) {
        throw new OidcLoginError(i18n.t('oidc-state-mismatch'))
    }
    const fail = (status: string) => new OidcLoginError(i18n.t('oidc-login-error', { status }))

    let response: Response
    try {
        response = await exchangeCode(oidc, callback.code, codeVerifier)
    } catch (error) {
        throw fail(String(error))
    }
    if (!response.ok) {
        throw fail(`${response.status} ${response.statusText}`)
    }
    const tokens: TokenResponse = await response.json()
    if (!tokens.id_token) {
        throw fail('no id_token in token response')
    }
    return { idToken: tokens.id_token, refreshToken: tokens.refresh_token }
}

/**
 * Refreshes the id token every `oidc.refreshInterval` ms. Failed refreshes are
 * skipped; the next one tries again. Returns a function that stops refreshing.
 */
export const keepTokenFresh = (oidc: OidcConfig, refreshToken: string, onIdToken: (idToken: string) => void) => {
    let currentRefreshToken = refreshToken
    const refresh = async () => {
        const response = await refreshTokens(oidc, currentRefreshToken)
        if (!response.ok) {
            return
        }
        const tokens: TokenResponse = await response.json()
        if (tokens.id_token) {
            onIdToken(tokens.id_token)
        }
        // Providers may rotate refresh tokens.
        if (tokens.refresh_token) {
            currentRefreshToken = tokens.refresh_token
        }
    }
    const timer = setInterval(() => void refresh().catch(() => {}), oidc.refreshInterval)
    return () => clearInterval(timer)
}

/** The stored basic auth credentials, if there are valid ones. The password itself may contain colons. */
export const readBasicCredentials = (stored: string | null) => {
    if (!stored) {
        return null
    }
    let decoded: string
    try {
        decoded = atob(stored)
    } catch {
        return null
    }
    const separator = decoded.indexOf(':')
    if (separator <= 0) {
        return null
    }
    return { username: decoded.slice(0, separator), password: decoded.slice(separator + 1) }
}
