import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native'
import { fonts, type ThemeColors } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'

/**
 * - display: page title (serif), like the web's Heading1
 * - title: section title (serif), like Heading2
 * - heading: card or sheet title (serif)
 * - body / bodyStrong: running text and list titles
 * - label: buttons, form labels
 * - caption: meta lines
 * - overline: small uppercase group label (settings groups)
 */
export type TextVariant =
    | 'display'
    | 'title'
    | 'heading'
    | 'body'
    | 'bodyStrong'
    | 'label'
    | 'caption'
    | 'captionStrong'
    | 'overline'

export type TextTone = 'default' | 'muted' | 'subtle' | 'primary' | 'destructive' | 'success' | 'onPrimary'

const variants = StyleSheet.create({
    display: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 34, letterSpacing: -0.3 },
    title: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 27, letterSpacing: -0.2 },
    heading: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 23 },
    body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
    bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
    label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19 },
    caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
    captionStrong: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
    overline: {
        fontFamily: fonts.semibold,
        fontSize: 11,
        lineHeight: 14,
        letterSpacing: 0.7,
        textTransform: 'uppercase',
    },
})

export const toneColor = (colors: ThemeColors, tone: TextTone): string => {
    switch (tone) {
        case 'muted':
            return colors.mutedForeground
        case 'subtle':
            return colors.subtleForeground
        case 'primary':
            return colors.primary
        case 'destructive':
            return colors.destructive
        case 'success':
            return colors.success
        case 'onPrimary':
            return colors.primaryForeground
        default:
            return colors.foreground
    }
}

export type AppTextProps = TextProps & {
    variant?: TextVariant
    tone?: TextTone
    align?: TextStyle['textAlign']
}

export const AppText = ({ variant = 'body', tone, align, style, ...rest }: AppTextProps) => {
    const { colors } = useTheme()
    const defaultTone: TextTone = variant === 'caption' || variant === 'overline' ? 'muted' : 'default'
    return (
        <Text
            style={[
                variants[variant],
                { color: toneColor(colors, tone ?? defaultTone) },
                align ? { textAlign: align } : null,
                style,
            ]}
            {...rest}
        />
    )
}
