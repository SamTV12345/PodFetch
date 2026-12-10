import { useMutation } from '@tanstack/react-query'
import { router } from 'expo-router'
import { fetchUserProfile, logInWithPassword, validateBasicAuth, validatePodFetchServer } from '@/client'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { signInWithOidc } from '@/utils/oidcLogin'
import { normalizeServerUrl } from '@/utils/serverSetup'

type Config = components['schemas']['ConfigModel']

export type FoundServer = { url: string; config: Config }

/** A failed step; its message is a translation key. */
class SetupError extends Error {}

/** The translation key of a failed step's message. */
export const setupErrorKey = (error: unknown, fallback: string) =>
    error instanceof SetupError ? error.message : fallback

/**
 * Saves server and login in one store update, then opens the app. One update
 * matters: the root layout redirects as soon as a server is set.
 */
const finishSetup = (session: Partial<ReturnType<typeof useStore.getState>>) => {
    useStore.setState(session)
    router.replace('/(tabs)')
}

/** Looks for a PodFetch server at the address; connects at once when it needs no login. */
export function useFindServer(onFound: (server: FoundServer) => void) {
    return useMutation({
        mutationFn: async (input: string): Promise<FoundServer> => {
            if (!input.trim()) throw new SetupError('server-url-required')
            const result = await validatePodFetchServer(input).catch(() => {
                throw new SetupError('connection-failed')
            })
            if (!result.success) throw new SetupError('server-not-found')
            return { url: normalizeServerUrl(input), config: result.config }
        },
        onSuccess: (server) => {
            if (server.config.basicAuth || server.config.oidcConfigured) {
                onFound(server)
            } else {
                finishSetup({ serverUrl: server.url, serverConfig: server.config, authType: 'none' })
            }
        },
    })
}

/** Logs in with username and password and keeps the API key from the profile. */
export function useBasicLogin(server: FoundServer) {
    return useMutation({
        mutationFn: async ({
            username,
            password,
            totpCode,
        }: {
            username: string
            password: string
            totpCode?: string
        }) => {
            if (!username.trim() || !password.trim()) throw new SetupError('auth-failed')
            const login = await logInWithPassword(server.url, username, password, totpCode)
            if (login.status === 'totp-required') throw new SetupError('totp-required')
            if (login.status === 'totp-invalid') throw new SetupError('TOTP_INVALID')
            if (login.status === 'totp-too-many') throw new SetupError('TOTP_TOO_MANY_ATTEMPTS')
            // With two-factor on, the session token stands in for the password.
            const secret = login.status === 'ok' ? login.secret : password
            if (!(await validateBasicAuth(server.url, username, secret))) throw new SetupError('auth-failed')
            const profile = await fetchUserProfile(server.url, username, secret)
            return { username, secret, profile }
        },
        onSuccess: ({ username, secret, profile }) =>
            finishSetup({
                serverUrl: server.url,
                serverConfig: server.config,
                authType: 'basic',
                basicAuthUsername: username,
                basicAuthPassword: secret,
                userProfile: profile,
                userApiKey: profile?.apiKey ?? null,
            }),
    })
}

/** Signs in with the server's identity provider. */
export function useSsoLogin(server: FoundServer) {
    return useMutation({
        mutationFn: async () => {
            const oidcConfig = server.config.oidcConfig
            if (!oidcConfig) throw new SetupError('oidc-failed')
            const tokens = await signInWithOidc(oidcConfig)
            if (!tokens) throw new SetupError('oidc-failed')
            return tokens
        },
        onSuccess: (tokens) =>
            finishSetup({
                serverUrl: server.url,
                serverConfig: server.config,
                authType: 'oidc',
                oidcAccessToken: tokens.access_token,
                ...(tokens.refresh_token ? { oidcRefreshToken: tokens.refresh_token } : {}),
                ...(tokens.expires_in ? { oidcTokenExpiry: Date.now() + tokens.expires_in * 1000 } : {}),
            }),
    })
}
