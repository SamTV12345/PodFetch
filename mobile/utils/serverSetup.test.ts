import { authStepFor, normalizeServerUrl } from './serverSetup'

it.each([
    ['  192.168.1.10:8000/ ', 'http://192.168.1.10:8000'],
    ['https://pod.example/', 'https://pod.example'],
    ['http://pod.example', 'http://pod.example'],
])('normalizes %p to %p', (input, url) => {
    expect(normalizeServerUrl(input)).toBe(url)
})

it.each([
    [{ basicAuth: true, oidcConfigured: true }, 'auth-choice'],
    [{ basicAuth: true, oidcConfigured: false }, 'basic-auth'],
    [{ basicAuth: false, oidcConfigured: true }, 'oidc'],
    [{ basicAuth: false, oidcConfigured: false }, null],
])('a server with %p asks for %p', (config, step) => {
    expect(authStepFor(config as never)).toBe(step)
})
