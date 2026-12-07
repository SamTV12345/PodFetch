import { act, renderHook } from '@testing-library/react'
import * as ReactNative from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { themeColors } from '@/constants/theme'
import { useStore } from '@/store/store'
import { useColorSchemeName, useTheme } from './useTheme'

describe('useColorSchemeName', () => {
    beforeEach(() => {
        useStore.setState({ themePreference: 'system' })
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('follows the system while the preference is "system"', () => {
        vi.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light')
        expect(renderHook(() => useColorSchemeName()).result.current).toBe('light')
    })

    it('falls back to dark when the system has no preference', () => {
        vi.spyOn(ReactNative, 'useColorScheme').mockReturnValue('unspecified')
        expect(renderHook(() => useColorSchemeName()).result.current).toBe('dark')
    })

    it('lets a stored choice override the system', () => {
        vi.spyOn(ReactNative, 'useColorScheme').mockReturnValue('dark')
        const { result } = renderHook(() => useTheme())

        act(() => useStore.getState().setThemePreference('light'))

        expect(result.current.scheme).toBe('light')
        expect(result.current.colors).toBe(themeColors.light)
    })
})
