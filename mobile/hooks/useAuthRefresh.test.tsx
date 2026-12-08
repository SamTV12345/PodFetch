import { act, renderHook } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { useAuthRefresh } from './useAuthRefresh'

const TOKEN = 'POST /realms/podfetch/protocol/openid-connect/token'
const MINUTE = 60_000

const oidcConfig = {
    authority: 'https://id.example/realms/podfetch',
    clientId: 'podfetch',
    jwksUri: '',
    redirectUri: 'podfetch://auth',
    refreshInterval: 60,
    scope: 'openid',
}

const loggedInWithOidc = (expiresInMs: number) =>
    useStore.setState({
        authType: 'oidc',
        oidcAccessToken: 'old-access',
        oidcRefreshToken: 'old-refresh',
        oidcTokenExpiry: Date.now() + expiresInMs,
        serverConfig: { oidcConfig } as never,
    })

beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-06-01T12:00:00Z') })
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockApi({ [TOKEN]: { json: { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600 } } })
})

afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
})

it('refreshes five minutes before the token expires and stores the new tokens', async () => {
    loggedInWithOidc(30 * MINUTE)
    await renderHook(() => useAuthRefresh())

    await act(() => jest.advanceTimersByTimeAsync(24 * MINUTE))
    expect(requestsTo(TOKEN)).toEqual([])

    await act(() => jest.advanceTimersByTimeAsync(1 * MINUTE))

    expect(requestsTo(TOKEN)).toHaveLength(1)
    expect(useStore.getState()).toMatchObject({
        oidcAccessToken: 'new-access',
        oidcRefreshToken: 'new-refresh',
        oidcTokenExpiry: Date.now() + 3600 * 1000,
    })
})

it('refreshes at once when the token is about to expire', async () => {
    loggedInWithOidc(2 * MINUTE)

    await renderHook(() => useAuthRefresh())
    await act(() => jest.advanceTimersByTimeAsync(0))

    expect(useStore.getState().oidcAccessToken).toBe('new-access')
})

it('refreshes at once when the token has already expired', async () => {
    loggedInWithOidc(-MINUTE)

    await renderHook(() => useAuthRefresh())
    await act(() => jest.advanceTimersByTimeAsync(0))

    expect(useStore.getState().oidcAccessToken).toBe('new-access')
})

it('keeps the refresh token when the provider sends no new one', async () => {
    mockApi({ [TOKEN]: { json: { access_token: 'new-access' } } })
    loggedInWithOidc(-MINUTE)
    const expiry = useStore.getState().oidcTokenExpiry

    await renderHook(() => useAuthRefresh())
    await act(() => jest.advanceTimersByTimeAsync(0))

    expect(useStore.getState()).toMatchObject({
        oidcAccessToken: 'new-access',
        oidcRefreshToken: 'old-refresh',
        oidcTokenExpiry: expiry,
    })
})

it('logs out when the refresh is rejected, so the user can log in again', async () => {
    mockApi({ [TOKEN]: { status: 400, json: { error: 'invalid_grant' } } })
    loggedInWithOidc(-MINUTE)

    await renderHook(() => useAuthRefresh())
    await act(() => jest.advanceTimersByTimeAsync(0))

    expect(useStore.getState()).toMatchObject({ authType: 'none', oidcAccessToken: null, oidcRefreshToken: null })
})

it('does not refresh for basic auth', async () => {
    useStore.setState({ authType: 'basic', basicAuthUsername: 'anna', basicAuthPassword: 'geheim' })

    const { result } = await renderHook(() => useAuthRefresh())
    await act(() => jest.advanceTimersByTimeAsync(60 * MINUTE))

    expect(requestsTo(TOKEN)).toEqual([])
    expect(result.current.isAuthenticated).toBeTruthy()
})

it('stops the timer when unmounted', async () => {
    loggedInWithOidc(30 * MINUTE)
    const { unmount } = await renderHook(() => useAuthRefresh())

    await unmount()
    await act(() => jest.advanceTimersByTimeAsync(60 * MINUTE))

    expect(requestsTo(TOKEN)).toEqual([])
})

it('cannot refresh without a refresh token', async () => {
    loggedInWithOidc(30 * MINUTE)
    useStore.setState({ oidcRefreshToken: null })
    const { result } = await renderHook(() => useAuthRefresh())

    let refreshed: boolean | undefined
    await act(async () => {
        refreshed = await result.current.performRefresh()
    })

    expect(refreshed).toBe(false)
    expect(requestsTo(TOKEN)).toEqual([])
})

it('is not authenticated without login', async () => {
    useStore.setState({ authType: 'none', oidcAccessToken: null })

    const { result } = await renderHook(() => useAuthRefresh())

    expect(result.current.isAuthenticated).toBeFalsy()
})
