import type { components } from '@/schema'

type Config = components['schemas']['ConfigModel']

export type AuthStep = 'auth-choice' | 'basic-auth' | 'oidc'

/** What the user typed as a server address, as the base URL the app talks to. */
export const normalizeServerUrl = (input: string): string => {
    const trimmed = input.trim()
    const withScheme = /^https?:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`
    return withScheme.replace(/\/$/, '')
}

/** Which login the server asks for; null when it needs none. */
export const authStepFor = (config: Config): AuthStep | null => {
    if (config.basicAuth && config.oidcConfigured) return 'auth-choice'
    if (config.basicAuth) return 'basic-auth'
    if (config.oidcConfigured) return 'oidc'
    return null
}
