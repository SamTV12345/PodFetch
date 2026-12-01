import type { components } from '../schema'

type User = components['schemas']['UserWithApiKey']
type Config = components['schemas']['ConfigModel']

export const aUser = (overrides: Partial<User> = {}): User => ({
    id: 'user-1',
    username: 'alice',
    role: 'user',
    createdAt: '2026-01-01T00:00:00Z',
    explicitConsent: true,
    readOnly: false,
    apiKey: 'api-key',
    ...overrides,
})

export const aConfig = (overrides: Partial<Config> = {}): Config => ({
    basicAuth: false,
    oidcConfigured: false,
    mopidyIntegrationEnabled: false,
    podindexConfigured: false,
    reverseProxy: false,
    transcriptionEnabled: false,
    rssFeed: 'http://localhost:3000/rss',
    serverUrl: 'http://localhost:3000/',
    wsUrl: 'ws://localhost:3000/',
    ...overrides,
})
