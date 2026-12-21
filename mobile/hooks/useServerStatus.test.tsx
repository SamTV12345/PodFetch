import { renderHook, waitFor } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { queryWrapper } from '@/test/render'
import { useServerStatus } from './useServerStatus'

beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none', offlineMode: false })
})

afterEach(() => jest.restoreAllMocks())

it('reports an unreachable server as a connection problem, not as no problem', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('Network request failed'))

    const { result } = await renderHook(() => useServerStatus(), { wrapper: queryWrapper() })

    await waitFor(() => expect(result.current.isChecking).toBe(false))
    expect(result.current.problem).toBe('connection-failed')
})
