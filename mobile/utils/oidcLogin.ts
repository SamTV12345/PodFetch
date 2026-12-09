import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import { exchangeOidcCode } from '@/client'
import type { components } from '@/schema'
import { createCodeChallenge, randomUrlSafeString } from './oidc'
import { oidcAuthorizationEndpoint, oidcTokenEndpoint } from './oidcEndpoints'

type OidcConfig = components['schemas']['OidcConfig']

/**
 * Signs in at the identity provider in the system browser (authorization code
 * flow with PKCE and state, like the web) and returns the tokens, or null when
 * the user closed the browser or the provider refused.
 */
export const signInWithOidc = async (oidcConfig: OidcConfig) => {
    const redirectUri = Linking.createURL('auth/callback')
    // offline_access gets the app a refresh token.
    const scope = oidcConfig.scope.includes('offline_access') ? oidcConfig.scope : `${oidcConfig.scope} offline_access`
    const codeVerifier = randomUrlSafeString()
    const state = randomUrlSafeString(16)

    const authUrl = new URL(oidcAuthorizationEndpoint(oidcConfig))
    authUrl.searchParams.set('client_id', oidcConfig.clientId)
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('scope', scope)
    authUrl.searchParams.set('state', state)
    authUrl.searchParams.set('code_challenge', await createCodeChallenge(codeVerifier))
    authUrl.searchParams.set('code_challenge_method', 'S256')
    authUrl.searchParams.set('prompt', 'consent')

    const result = await WebBrowser.openAuthSessionAsync(authUrl.toString(), redirectUri)
    if (result.type !== 'success' || !result.url) return null

    const callback = new URL(result.url).searchParams
    const code = callback.get('code')
    // A callback that doesn't carry our state belongs to another login: ignore its code.
    if (!code || callback.get('state') !== state) return null

    return exchangeOidcCode(oidcTokenEndpoint(oidcConfig), code, oidcConfig.clientId, redirectUri, codeVerifier)
}
