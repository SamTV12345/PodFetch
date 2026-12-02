import {
    completeOidcLogin,
    keepTokenFresh,
    OidcLoginError,
    planAuth,
    readBasicCredentials,
} from '@/features/auth/bootstrap'
import { setAuth, setLogin } from '@/features/auth/loginStorage'
import {
    OIDC_STATE_KEY,
    PKCE_VERIFIER_KEY,
    rememberLoginError,
    startLogin,
    urlAfterCallback,
} from '@/features/auth/oidc'
import { getConfigFromHtmlFile } from '@/lib/config'
import { $api } from '@/lib/http'
import { queryClient } from './queryClient'

const BASE_URL = import.meta.env.BASE_URL
const loginUrl = `${window.location.origin}${BASE_URL}login`

/**
 * Stays on the login page with the message instead of redirecting to the
 * provider again, which would loop if the provider keeps rejecting us.
 */
const showLoginError = (message: string) => {
    console.error('OIDC login failed:', message)
    sessionStorage.removeItem(PKCE_VERIFIER_KEY)
    sessionStorage.removeItem(OIDC_STATE_KEY)
    rememberLoginError(message)
    window.location.replace(loginUrl)
}

/** The router path for a URL of the app (the router's basename is the app's base path). */
const toRouterPath = (url: string) => {
    const base = BASE_URL.replace(/\/+$/, '')
    return url.startsWith(base) ? url.slice(base.length) || '/' : url
}

/**
 * Authenticates before the first render: completes or starts the OIDC login,
 * or checks stored basic auth credentials.
 *
 * @returns whether to render the app; false while the browser is being sent elsewhere.
 */
export const bootstrapAuth = async (navigate: (path: string) => Promise<void>): Promise<boolean> => {
    const plan = planAuth(getConfigFromHtmlFile(), window.location)

    switch (plan.kind) {
        case 'none':
            return true

        case 'oidc-error':
            setLogin({ rememberMe: false, loginType: 'oidc' })
            showLoginError(plan.message)
            return false

        case 'oidc-login':
            setLogin({ rememberMe: false, loginType: 'oidc' })
            await startLogin(plan.oidc)
            return false

        case 'oidc-callback': {
            setLogin({ rememberMe: false, loginType: 'oidc' })
            let tokens: Awaited<ReturnType<typeof completeOidcLogin>>
            try {
                tokens = await completeOidcLogin(plan.oidc, plan)
            } catch (error) {
                showLoginError(error instanceof OidcLoginError ? error.message : String(error))
                return false
            }
            setAuth(tokens.idToken)
            if (tokens.refreshToken) {
                keepTokenFresh(plan.oidc, tokens.refreshToken, setAuth)
            }
            // The router already exists with the callback URL, so let it navigate:
            // replaceState alone would leave it on the login route for callbacks on /ui/login.
            await navigate(toRouterPath(urlAfterCallback(window.location, BASE_URL)))
            return true
        }

        case 'basic': {
            setLogin({ rememberMe: false, loginType: 'basic' })
            const credentials = readBasicCredentials(sessionStorage.getItem('auth') || localStorage.getItem('auth'))
            if (!credentials) {
                window.location.replace(loginUrl)
                return false
            }
            // Checked in the background; stale credentials send the user to the login page.
            queryClient
                .fetchQuery($api.queryOptions('post', '/api/v1/login', { body: credentials }, { retry: false }))
                .catch(() => window.location.replace(loginUrl))
            return true
        }
    }
}
