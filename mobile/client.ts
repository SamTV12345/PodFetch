import createFetchClient, { type Middleware } from 'openapi-fetch'
import createClient from 'openapi-react-query'
import uuid from 'react-native-uuid'
import type { components, paths } from '@/schema'
import { useStore } from '@/store/store'
import { log } from './utils/log'

// The server is chosen at runtime (setup screen, server switch), so it is
// read per request instead of once when this module loads.
const getBaseUrl = () => {
    const serverUrl = useStore.getState().serverUrl
    return serverUrl ? serverUrl.replace(/\/$/, '') : ''
}

/** A request the server refused because the login is missing, wrong or expired. */
export class AuthError extends Error {
    constructor(readonly status: number) {
        super(`Server answered ${status}`)
        this.name = 'AuthError'
    }
}

export const isAuthError = (error: unknown): error is AuthError => error instanceof AuthError

const fetchClient = createFetchClient<paths>()

const authMiddleware: Middleware = {
    async onRequest({ request }) {
        const state = useStore.getState()

        if (state.authType === 'basic' && state.basicAuthUsername && state.basicAuthPassword) {
            const credentials = btoa(`${state.basicAuthUsername}:${state.basicAuthPassword}`)
            request.headers.set('Authorization', `Basic ${credentials}`)
        } else if (state.authType === 'oidc' && state.oidcAccessToken) {
            request.headers.set('Authorization', `Bearer ${state.oidcAccessToken}`)
        }

        return request
    },
    // openapi-fetch hands the response body to the caller as `error`, which often is empty
    // for 401/403; throw instead so screens can tell a rejected login from other failures.
    async onResponse({ response }) {
        if (response.status === 401 || response.status === 403) {
            throw new AuthError(response.status)
        }
        // Returning the same Response object makes openapi-fetch throw
        // "must return new Response()"; pass through by returning nothing.
    },
}

fetchClient.use(authMiddleware)

const HTTP_METHODS = new Set(['GET', 'PUT', 'POST', 'DELETE', 'OPTIONS', 'HEAD', 'PATCH', 'TRACE'])

/** fetchClient, but every request goes to the server currently in the store. */
const currentServerClient = new Proxy(fetchClient, {
    get(target, property, receiver) {
        const value = Reflect.get(target, property, receiver)
        if (typeof property !== 'string' || !HTTP_METHODS.has(property) || typeof value !== 'function') {
            return value
        }
        return (url: unknown, init?: Record<string, unknown>) =>
            value.call(target, url, { ...init, baseUrl: getBaseUrl() })
    },
})

export const $api = createClient(currentServerClient)

const createAuthenticatedClient = (serverUrl: string, username: string, password: string) => {
    const client = createFetchClient<paths>({
        baseUrl: serverUrl.replace(/\/$/, ''),
        headers: {
            Authorization: `Basic ${btoa(`${username}:${password}`)}`,
        },
    })
    return client
}

export type ServerConfigResult =
    | {
          success: true
          config: components['schemas']['ConfigModel']
      }
    | {
          success: false
          error: string
      }

export const validatePodFetchServer = async (url: string): Promise<ServerConfigResult> => {
    try {
        let normalizedUrl = url.trim()
        if (!normalizedUrl.startsWith('http://') && !normalizedUrl.startsWith('https://')) {
            normalizedUrl = `http://${normalizedUrl}`
        }
        normalizedUrl = normalizedUrl.replace(/\/$/, '')

        const tempClient = createFetchClient<paths>({
            baseUrl: normalizedUrl,
        })

        const { data, error } = await tempClient.GET('/api/v1/sys/config')

        if (data) {
            return { success: true, config: data }
        }

        return { success: false, error: error ? String(error) : 'Server returned an error' }
    } catch (error) {
        // A network failure (unreachable host, refused connection, TLS) is not
        // "this is not a PodFetch server": rethrow so the caller reports a
        // connection problem instead of mislabelling it as a wrong server.
        log.error('Server validation failed:', error)
        throw error
    }
}

export const validateBasicAuth = async (url: string, username: string, password: string): Promise<boolean> => {
    try {
        let normalizedUrl = url.trim().replace(/\/$/, '')
        if (!normalizedUrl.startsWith('http://') && !normalizedUrl.startsWith('https://')) {
            normalizedUrl = `http://${normalizedUrl}`
        }

        const client = createAuthenticatedClient(normalizedUrl, username, password)
        const { data, error } = await client.GET('/api/v1/podcasts')

        return !error && !!data
    } catch (error) {
        log.error('Basic auth validation failed:', error)
        return false
    }
}

/** How a login with password (and maybe a code) went. */
export type PasswordLogin =
    /** `secret` is what to send as the password from now on: a session token with two-factor on. */
    { status: 'ok'; secret: string } | { status: 'totp-required' | 'totp-invalid' | 'totp-too-many' | 'failed' }

/**
 * Logs in at `/api/v1/login`. Accounts with two-factor login need a code
 * and get a session token that stands in for the password.
 */
export const logInWithPassword = async (
    url: string,
    username: string,
    password: string,
    totpCode?: string,
): Promise<PasswordLogin> => {
    try {
        const client = createFetchClient<paths>({ baseUrl: url.replace(/\/$/, '') })
        const { data, error } = await client.POST('/api/v1/login', {
            body: totpCode ? { username, password, totpCode } : { username, password },
        })
        if (!error) return { status: 'ok', secret: data?.sessionToken ?? password }
        const code = (error as { errorCode?: string } | undefined)?.errorCode
        if (code === 'TOTP_REQUIRED') return { status: 'totp-required' }
        if (code === 'TOTP_INVALID') return { status: 'totp-invalid' }
        if (code === 'TOTP_TOO_MANY_ATTEMPTS') return { status: 'totp-too-many' }
        return { status: 'failed' }
    } catch (error) {
        log.error('Login failed:', error)
        return { status: 'failed' }
    }
}

export const fetchUserProfile = async (
    serverUrl: string,
    username: string,
    password: string,
): Promise<components['schemas']['UserWithApiKey'] | null> => {
    try {
        const normalizedUrl = serverUrl.replace(/\/$/, '')
        const client = createAuthenticatedClient(normalizedUrl, username, password)

        const { data, error } = await client.GET('/api/v1/users/{username}', {
            params: {
                path: { username },
            },
        })

        if (error) {
            log.error('Failed to fetch user profile:', error)
            return null
        }

        return data ?? null
    } catch (error) {
        log.error('Failed to fetch user profile:', error)
        return null
    }
}

export const exchangeOidcCode = async (
    tokenEndpoint: string,
    code: string,
    clientId: string,
    redirectUri: string,
    codeVerifier?: string,
): Promise<{
    access_token: string
    refresh_token?: string
    expires_in?: number
} | null> => {
    try {
        const body = new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            client_id: clientId,
            redirect_uri: redirectUri,
            ...(codeVerifier && { code_verifier: codeVerifier }),
        })

        const response = await fetch(tokenEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
        })

        if (response.ok) {
            return await response.json()
        }
        return null
    } catch (error) {
        log.error('OIDC token exchange failed:', error)
        return null
    }
}

export const refreshOidcToken = async (
    tokenEndpoint: string,
    refreshToken: string,
    clientId: string,
): Promise<{
    access_token: string
    refresh_token?: string
    expires_in?: number
} | null> => {
    try {
        const body = new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
            client_id: clientId,
        })

        const response = await fetch(tokenEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
        })

        if (response.ok) {
            return await response.json()
        }
        return null
    } catch (error) {
        log.error('OIDC token refresh failed:', error)
        return null
    }
}

export const updateUserProfile = async (
    serverUrl: string,
    username: string,
    password: string,
    updateData: components['schemas']['UserCoreUpdateModel'],
): Promise<components['schemas']['UserWithApiKey'] | null> => {
    try {
        const normalizedUrl = serverUrl.replace(/\/$/, '')
        const client = createAuthenticatedClient(normalizedUrl, username, password)

        const { data, error } = await client.PUT('/api/v1/users/{username}', {
            params: {
                path: { username: updateData.username },
            },
            body: updateData,
        })

        if (error) {
            log.error('Failed to update user profile:', error)
            return null
        }

        return data ?? null
    } catch (error) {
        log.error('Failed to update user profile:', error)
        return null
    }
}

export const generateNewApiKey = (): string => {
    const generatedUUID = uuid.v4()
    return generatedUUID.replace(/-/g, '')
}
