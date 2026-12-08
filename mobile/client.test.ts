import { useStore } from '@/store/store'
import { mockApi, requests, requestsTo } from '@/test/api'
import {
    $api,
    exchangeOidcCode,
    fetchUserProfile,
    generateNewApiKey,
    isAuthError,
    refreshOidcToken,
    updateUserProfile,
    validateBasicAuth,
    validatePodFetchServer,
} from './client'

type QueryFn = (context: { queryKey: unknown[]; signal: AbortSignal }) => Promise<unknown>

/** Runs a $api query the way TanStack Query would, without a component around it. */
const runQuery = (path: '/api/v1/podcasts') => {
    const { queryFn, queryKey } = $api.queryOptions('get', path) as unknown as { queryFn: QueryFn; queryKey: unknown[] }
    return queryFn({ queryKey, signal: new AbortController().signal })
}

beforeEach(() => {
    useStore.setState({
        serverUrl: null,
        authType: 'none',
        basicAuthUsername: null,
        basicAuthPassword: null,
        oidcAccessToken: null,
    })
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

describe('$api', () => {
    it('talks to the server chosen after the app started', async () => {
        mockApi({ 'GET /api/v1/podcasts': { json: [] } })

        useStore.setState({ serverUrl: 'https://first.example/' })
        await runQuery('/api/v1/podcasts')
        useStore.setState({ serverUrl: 'https://second.example' })
        await runQuery('/api/v1/podcasts')

        expect(requests.map((r) => r.url)).toEqual([
            'https://first.example/api/v1/podcasts',
            'https://second.example/api/v1/podcasts',
        ])
    })

    it('sends basic auth credentials', async () => {
        mockApi({ 'GET /api/v1/podcasts': { json: [] } })
        useStore.setState({
            serverUrl: 'https://pod.example',
            authType: 'basic',
            basicAuthUsername: 'anna',
            basicAuthPassword: 'geheim',
        })

        await runQuery('/api/v1/podcasts')

        expect(requests[0].headers.get('Authorization')).toBe(`Basic ${btoa('anna:geheim')}`)
    })

    it('sends the OIDC access token', async () => {
        mockApi({ 'GET /api/v1/podcasts': { json: [] } })
        useStore.setState({ serverUrl: 'https://pod.example', authType: 'oidc', oidcAccessToken: 'token-1' })

        await runQuery('/api/v1/podcasts')

        expect(requests[0].headers.get('Authorization')).toBe('Bearer token-1')
    })

    it('sends no Authorization header without login', async () => {
        mockApi({ 'GET /api/v1/podcasts': { json: [] } })
        useStore.setState({ serverUrl: 'https://pod.example', authType: 'basic', basicAuthUsername: 'anna' })

        await runQuery('/api/v1/podcasts')

        expect(requests[0].headers.get('Authorization')).toBeNull()
    })

    it.each([401, 403])('turns a %p into an AuthError the screens can recognise', async (status) => {
        mockApi({ 'GET /api/v1/podcasts': { status } })
        useStore.setState({ serverUrl: 'https://pod.example' })

        const error = await runQuery('/api/v1/podcasts').catch((e: unknown) => e)

        expect(isAuthError(error)).toBe(true)
        expect(error).toMatchObject({ status })
    })

    it('leaves other server errors to the caller', async () => {
        mockApi({ 'GET /api/v1/podcasts': { status: 500, json: { error: 'boom' } } })
        useStore.setState({ serverUrl: 'https://pod.example' })

        const error = await runQuery('/api/v1/podcasts').catch((e: unknown) => e)

        expect(isAuthError(error)).toBe(false)
        expect(error).toEqual({ error: 'boom' })
    })
})

describe('validatePodFetchServer', () => {
    const config = { basicAuth: false, oidcConfigured: false }

    it('adds http:// and drops the trailing slash before asking for the config', async () => {
        mockApi({ 'GET /api/v1/sys/config': { json: config } })

        const result = await validatePodFetchServer('  192.168.1.10:8000/ ')

        expect(result).toEqual({ success: true, config })
        expect(requests[0].url).toBe('http://192.168.1.10:8000/api/v1/sys/config')
    })

    it('keeps https when given', async () => {
        mockApi({ 'GET /api/v1/sys/config': { json: config } })

        await validatePodFetchServer('https://pod.example')

        expect(requests[0].url).toBe('https://pod.example/api/v1/sys/config')
    })

    it('reports a server that answers with an error', async () => {
        mockApi({ 'GET /api/v1/sys/config': { status: 500, json: { error: 'boom' } } })

        expect(await validatePodFetchServer('https://pod.example')).toEqual(expect.objectContaining({ success: false }))
    })

    it('reports an unreachable server', async () => {
        ;(global.fetch as jest.Mock).mockRejectedValueOnce(new TypeError('Network request failed'))

        expect(await validatePodFetchServer('https://down.example')).toEqual({
            success: false,
            error: 'Connection failed',
        })
    })
})

describe('validateBasicAuth', () => {
    it('accepts credentials the server takes', async () => {
        mockApi({ 'GET /api/v1/podcasts': { json: [] } })

        expect(await validateBasicAuth('pod.example/', 'anna', 'geheim')).toBe(true)
        expect(requests[0].url).toBe('http://pod.example/api/v1/podcasts')
        expect(requests[0].headers.get('Authorization')).toBe(`Basic ${btoa('anna:geheim')}`)
    })

    it('rejects credentials the server refuses', async () => {
        mockApi({ 'GET /api/v1/podcasts': { status: 401, json: { error: 'unauthorized' } } })

        expect(await validateBasicAuth('https://pod.example', 'anna', 'falsch')).toBe(false)
    })

    it('rejects when the server cannot be reached', async () => {
        ;(global.fetch as jest.Mock).mockRejectedValueOnce(new TypeError('Network request failed'))

        expect(await validateBasicAuth('https://pod.example', 'anna', 'geheim')).toBe(false)
    })
})

describe('user profile', () => {
    const profile = { username: 'anna', role: 'admin', apiKey: 'key' }

    it('loads the profile of the logged in user', async () => {
        mockApi({ 'GET /api/v1/users/{username}': { json: profile } })

        expect(await fetchUserProfile('https://pod.example/', 'anna', 'geheim')).toEqual(profile)
        expect(requests[0].url).toBe('https://pod.example/api/v1/users/anna')
    })

    it('returns null when the profile cannot be loaded', async () => {
        mockApi({ 'GET /api/v1/users/{username}': { status: 403, json: {} } })

        expect(await fetchUserProfile('https://pod.example', 'anna', 'geheim')).toBeNull()
    })

    it('updates the profile under the new username', async () => {
        mockApi({ 'PUT /api/v1/users/{username}': { json: { ...profile, username: 'anna2' } } })
        const update = { username: 'anna2', password: 'neu' } as never

        const result = await updateUserProfile('https://pod.example', 'anna', 'geheim', update)

        expect(result).toEqual(expect.objectContaining({ username: 'anna2' }))
        const [request] = requestsTo('PUT /api/v1/users/{username}')
        expect(request.url).toBe('https://pod.example/api/v1/users/anna2')
        expect(request.body).toEqual(update)
        expect(request.headers.get('Authorization')).toBe(`Basic ${btoa('anna:geheim')}`)
    })

    it('returns null when the update fails', async () => {
        mockApi({ 'PUT /api/v1/users/{username}': { status: 400, json: {} } })

        expect(await updateUserProfile('https://pod.example', 'anna', 'geheim', { username: 'x' } as never)).toBeNull()
    })
})

describe('OIDC tokens', () => {
    const tokens = { access_token: 'access', refresh_token: 'refresh', expires_in: 300 }
    const TOKEN = 'POST /realms/podfetch/token'
    const endpoint = 'https://id.example/realms/podfetch/token'

    it('exchanges the authorization code with PKCE verifier as a form post', async () => {
        mockApi({ [TOKEN]: { json: tokens } })

        expect(await exchangeOidcCode(endpoint, 'code-1', 'podfetch', 'podfetch://auth', 'verifier')).toEqual(tokens)

        const [request] = requestsTo(TOKEN)
        expect(request.headers.get('Content-Type')).toBe('application/x-www-form-urlencoded')
        expect(Object.fromEntries(new URLSearchParams(request.body as string))).toEqual({
            grant_type: 'authorization_code',
            code: 'code-1',
            client_id: 'podfetch',
            redirect_uri: 'podfetch://auth',
            code_verifier: 'verifier',
        })
    })

    it('leaves the verifier out when there is none', async () => {
        mockApi({ [TOKEN]: { json: tokens } })

        await exchangeOidcCode(endpoint, 'code-1', 'podfetch', 'podfetch://auth')

        expect(new URLSearchParams(requestsTo(TOKEN)[0].body as string).has('code_verifier')).toBe(false)
    })

    it('returns null when the identity provider rejects the code', async () => {
        mockApi({ [TOKEN]: { status: 400, json: { error: 'invalid_grant' } } })

        expect(await exchangeOidcCode(endpoint, 'old', 'podfetch', 'podfetch://auth')).toBeNull()
    })

    it('refreshes the access token', async () => {
        mockApi({ [TOKEN]: { json: tokens } })

        expect(await refreshOidcToken(endpoint, 'refresh-1', 'podfetch')).toEqual(tokens)
        expect(Object.fromEntries(new URLSearchParams(requestsTo(TOKEN)[0].body as string))).toEqual({
            grant_type: 'refresh_token',
            refresh_token: 'refresh-1',
            client_id: 'podfetch',
        })
    })

    it('returns null when refreshing fails or the provider is unreachable', async () => {
        mockApi({ [TOKEN]: { status: 400, json: {} } })
        expect(await refreshOidcToken(endpoint, 'expired', 'podfetch')).toBeNull()

        ;(global.fetch as jest.Mock).mockRejectedValueOnce(new TypeError('Network request failed'))
        expect(await refreshOidcToken(endpoint, 'expired', 'podfetch')).toBeNull()
    })
})

it('generates api keys as 32 hex characters without dashes', () => {
    const key = generateNewApiKey()

    expect(key).toMatch(/^[0-9a-f]{32}$/)
    expect(generateNewApiKey()).not.toBe(key)
})
