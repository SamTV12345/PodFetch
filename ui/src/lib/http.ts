import createClient, { type Middleware } from 'openapi-fetch'
import createTanstackQueryClient from 'openapi-react-query'
import i18n from '@/language/i18n'
import type { paths } from '../../schema'
import { getConfigFromHtmlFile } from './config'
import { APIError, type ErrorDetails } from './errors'
import { enqueueSnackbar } from './toast'

const { origin } = window.location

/** The API's base URL: the origin, plus the sub directory PodFetch runs under (everything before `/ui/`). */
export const apiURL = `${origin}${/^(.*?)\/ui(\/|$)/.exec(window.location.pathname)?.[1] ?? ''}`
export const uiURL = `${origin}/ui`

export const client = createClient<paths>({ baseUrl: apiURL })

const config = getConfigFromHtmlFile()

/** The stored credential (basic auth string or OIDC id token) as an Authorization header value. */
const authorization = () => {
    const auth = localStorage.getItem('auth') || sessionStorage.getItem('auth')
    if (!auth) return undefined
    if (config?.basicAuth) return `Basic ${auth}`
    if (config?.oidcConfigured) return `Bearer ${auth}`
    return undefined
}

/** Answers callers handle themselves, without a toast. */
const QUIET_ERRORS = new Set(['TOTP_REQUIRED'])

const parseJson = (text: string): unknown => {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

/**
 * Authenticates every request. A failed response with a PodFetch error body
 * shows its translated message and throws an APIError (callers need not toast
 * it again); any other failure throws a plain Error.
 */
const authMiddleware: Middleware = {
    onRequest({ request }) {
        request.headers.set('Content-Type', 'application/json')
        const header = authorization()
        if (header) {
            request.headers.set('Authorization', header)
        }
        return request
    },
    async onResponse({ response }) {
        if (response.ok || response.body == null) {
            return response
        }
        const text = await response.text()
        const error = parseJson(text) as ErrorDetails | undefined
        if (error?.errorCode) {
            // The login page asks for the code itself instead of showing an error.
            if (!QUIET_ERRORS.has(error.errorCode)) {
                enqueueSnackbar(i18n.t(error.errorCode, error.arguments ?? {}), { variant: 'error' })
            }
            throw new APIError(error)
        }
        throw new Error(`Request failed: ${text || response.statusText}`)
    },
}

client.use(authMiddleware)

export const $api = createTanstackQueryClient(client)
