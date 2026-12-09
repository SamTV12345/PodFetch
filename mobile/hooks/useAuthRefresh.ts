import { useEffect } from 'react'
import { refreshOidcToken } from '@/client'
import { useStore } from '@/store/store'
import { log } from '@/utils/log'
import { oidcTokenEndpoint } from '@/utils/oidcEndpoints'

/** Tokens are renewed this long before they expire. */
const REFRESH_BEFORE_EXPIRY_MS = 5 * 60 * 1000

/**
 * Renews the OIDC tokens with the refresh token. Reads the store when it runs,
 * so a timer never uses tokens from an older render. Logs out when the
 * identity provider refuses, so the user can sign in again.
 */
export const refreshOidcSession = async (): Promise<boolean> => {
    const { oidcRefreshToken, serverConfig } = useStore.getState()
    if (!oidcRefreshToken || !serverConfig?.oidcConfig) {
        log.warn('Cannot refresh: missing refresh token or OIDC config')
        return false
    }

    const result = await refreshOidcToken(
        oidcTokenEndpoint(serverConfig.oidcConfig),
        oidcRefreshToken,
        serverConfig.oidcConfig.clientId,
    )
    const state = useStore.getState()
    if (!result) {
        state.clearAuth()
        return false
    }
    state.setOidcAccessToken(result.access_token)
    if (result.refresh_token) state.setOidcRefreshToken(result.refresh_token)
    if (result.expires_in) state.setOidcTokenExpiry(Date.now() + result.expires_in * 1000)
    return true
}

/** Keeps an OIDC login alive by refreshing the tokens before they expire; belongs in the root layout. */
export const useAuthRefresh = () => {
    const authType = useStore((state) => state.authType)
    const oidcAccessToken = useStore((state) => state.oidcAccessToken)
    const oidcTokenExpiry = useStore((state) => state.oidcTokenExpiry)
    const hasBasicCredentials = useStore((state) => Boolean(state.basicAuthUsername && state.basicAuthPassword))

    useEffect(() => {
        if (authType !== 'oidc' || !oidcTokenExpiry || !oidcAccessToken) return

        const refreshIn = Math.max(0, oidcTokenExpiry - Date.now() - REFRESH_BEFORE_EXPIRY_MS)
        const timer = setTimeout(() => {
            refreshOidcSession()
        }, refreshIn)
        return () => clearTimeout(timer)
    }, [authType, oidcTokenExpiry, oidcAccessToken])

    return {
        performRefresh: refreshOidcSession,
        isAuthenticated:
            (authType === 'basic' && hasBasicCredentials) || (authType === 'oidc' && Boolean(oidcAccessToken)),
    }
}
