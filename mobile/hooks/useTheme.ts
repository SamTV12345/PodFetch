import { useMemo } from 'react'
import { type ImageStyle, type TextStyle, useColorScheme, type ViewStyle } from 'react-native'
import { type ColorSchemeName, type Theme, themeColors } from '@/constants/theme'
import { useStore } from '@/store/store'

/** Light or dark: the stored preference, or the system's while it is "system". */
export const useColorSchemeName = (): ColorSchemeName => {
    const preference = useStore((state) => state.themePreference)
    const system = useColorScheme()
    if (preference === 'light' || preference === 'dark') return preference
    return system === 'light' ? 'light' : 'dark'
}

export const useTheme = (): Theme => {
    const scheme = useColorSchemeName()
    return useMemo(() => ({ scheme, colors: themeColors[scheme] }), [scheme])
}

/**
 * Styles that depend on the theme, rebuilt only when it changes:
 *
 *     const makeStyles = (theme: Theme) => StyleSheet.create({...})
 *     const styles = useThemedStyles(makeStyles)
 */
export const useThemedStyles = <T extends Record<keyof T, ViewStyle | TextStyle | ImageStyle>>(
    factory: (theme: Theme) => T,
): T => {
    const theme = useTheme()
    return useMemo(() => factory(theme), [factory, theme])
}
