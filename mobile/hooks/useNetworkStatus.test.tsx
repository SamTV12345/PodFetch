import { act, renderHook, waitFor } from '@testing-library/react-native'
import { syncService } from '@/store/syncService'
import { setOnline } from '@/test/network'
import { queryWrapper } from '@/test/render'
import { useNetworkStatus } from './useNetworkStatus'

beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}))

afterEach(() => {
    syncService.stopAutoSync()
    jest.useRealTimers()
    jest.restoreAllMocks()
})

it('reports the connection once it has been checked', async () => {
    setOnline(false)

    const { result } = await renderHook(() => useNetworkStatus(), { wrapper: queryWrapper() })

    await waitFor(() => expect(result.current.isChecking).toBe(false))
    expect(result.current.isOnline).toBe(false)
})

it('follows changes the auto sync notices', async () => {
    jest.useFakeTimers()
    const { result } = await renderHook(() => useNetworkStatus(), { wrapper: queryWrapper() })
    syncService.startAutoSync(1000)
    await act(() => jest.advanceTimersByTimeAsync(1000))
    expect(result.current.isOnline).toBe(true)

    setOnline(false)
    await act(() => jest.advanceTimersByTimeAsync(1000))

    await waitFor(() => expect(result.current.isOnline).toBe(false))
})

it('checks again on refresh', async () => {
    const { result } = await renderHook(() => useNetworkStatus(), { wrapper: queryWrapper() })
    await waitFor(() => expect(result.current.isOnline).toBe(true))
    setOnline(false)

    let online: boolean | undefined
    await act(async () => {
        online = await result.current.refresh()
    })

    expect(online).toBe(false)
    await waitFor(() => expect(result.current.isOnline).toBe(false))
})
