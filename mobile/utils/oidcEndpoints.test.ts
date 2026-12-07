import { describe, expect, it } from 'vitest'
import type { components } from '@/schema'
import { oidcAuthorizationEndpoint, oidcTokenEndpoint } from './oidcEndpoints'

const config = (overrides: Partial<components['schemas']['OidcConfig']> = {}) =>
    ({
        authority: 'https://id.example/realms/pod',
        clientId: 'app',
        scope: 'openid',
        ...overrides,
    }) as components['schemas']['OidcConfig']

describe('OIDC endpoints', () => {
    it('uses the endpoints the server sends', () => {
        const withEndpoints = config({
            authorizationEndpoint: 'https://id.example/authorize',
            tokenEndpoint: 'https://id.example/token',
        })
        expect(oidcAuthorizationEndpoint(withEndpoints)).toBe('https://id.example/authorize')
        expect(oidcTokenEndpoint(withEndpoints)).toBe('https://id.example/token')
    })

    it('falls back to the Keycloak paths for older servers', () => {
        expect(oidcAuthorizationEndpoint(config())).toBe('https://id.example/realms/pod/protocol/openid-connect/auth')
        expect(oidcTokenEndpoint(config())).toBe('https://id.example/realms/pod/protocol/openid-connect/token')
    })
})
