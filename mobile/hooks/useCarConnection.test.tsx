import { act, renderHook } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { useCarConnection } from './useCarConnection'

const mockSetConnection = jest.fn()
const mockClearConnection = jest.fn()

jest.mock('react-native', () => {
    const actual = jest.requireActual('react-native')
    actual.Platform.OS = 'android'
    return actual
})

jest.mock('expo', () => ({
    requireOptionalNativeModule: () => ({
        setConnection: (...args: unknown[]) => mockSetConnection(...args),
        clearConnection: () => mockClearConnection(),
    }),
}))

describe('useCarConnection', () => {
    beforeEach(() => {
        mockSetConnection.mockClear()
        mockClearConnection.mockClear()
    })

    it('hands the car the server and API key, whatever the login', async () => {
        useStore.setState({ serverUrl: 'https://pods.example', userApiKey: 'key-1', authType: 'oidc' })
        await renderHook(() => useCarConnection())
        expect(mockSetConnection).toHaveBeenLastCalledWith('https://pods.example', 'key-1')
    })

    it('needs no key for a server without login', async () => {
        useStore.setState({ serverUrl: 'https://pods.example', userApiKey: null, authType: 'none' })
        await renderHook(() => useCarConnection())
        expect(mockSetConnection).toHaveBeenLastCalledWith('https://pods.example', '')
    })

    it('signs the car out when the app logs out', async () => {
        useStore.setState({ serverUrl: 'https://pods.example', userApiKey: 'key-1', authType: 'basic' })
        await renderHook(() => useCarConnection())
        await act(() => useStore.setState({ serverUrl: null, userApiKey: null }))
        expect(mockClearConnection).toHaveBeenCalled()
    })
})
