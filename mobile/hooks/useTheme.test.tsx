import { act, renderHook } from '@testing-library/react-native'
import { useColorScheme } from 'react-native'
import { themeColors } from '@/constants/theme'
import { useStore } from '@/store/store'
import { useColorSchemeName, useTheme } from './useTheme'

// The system's color scheme, set per test.
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: jest.fn() }))
const systemScheme = jest.mocked(useColorScheme)

describe('useColorSchemeName', () => {
    beforeEach(() => {
        useStore.setState({ themePreference: 'system' })
    })

    it('follows the system while the preference is "system"', async () => {
        systemScheme.mockReturnValue('light')
        expect((await renderHook(() => useColorSchemeName())).result.current).toBe('light')
    })

    it('falls back to dark when the system has no preference', async () => {
        systemScheme.mockReturnValue('unspecified')
        expect((await renderHook(() => useColorSchemeName())).result.current).toBe('dark')
    })

    it('lets a stored choice override the system', async () => {
        systemScheme.mockReturnValue('dark')
        const { result } = await renderHook(() => useTheme())

        await act(() => useStore.getState().setThemePreference('light'))

        expect(result.current.scheme).toBe('light')
        expect(result.current.colors).toBe(themeColors.light)
    })
})
