import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import { type Edge, SafeAreaView } from 'react-native-safe-area-context'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'

type ScreenProps = {
    children: ReactNode
    edges?: Edge[]
    style?: StyleProp<ViewStyle>
}

/** The paper (or night) background every screen sits on. */
export const Screen = ({ children, edges = ['top'], style }: ScreenProps) => {
    const { colors } = useTheme()
    return (
        <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: colors.background }, style]}>
            {children}
        </SafeAreaView>
    )
}

type ScreenHeaderProps = {
    title?: string
    /** Small line above the title (e.g. "Now playing"). */
    eyebrow?: string
    /** Makes the title a link; `label` tells screen readers where it goes. */
    titleLink?: { label: string; onPress: () => void }
    /** Leading icon: back chevron by default, a down chevron for modals. */
    leading?: 'back' | 'close' | 'none'
    onBack?: () => void
    trailing?: ReactNode
}

/** Back button, centered title and actions for screens without a native header. */
export const ScreenHeader = ({ title, eyebrow, titleLink, leading = 'back', onBack, trailing }: ScreenHeaderProps) => {
    const { t } = useTranslation()
    const titleText = title && (
        <AppText variant="label" align="center" numberOfLines={1}>
            {title}
        </AppText>
    )
    return (
        <View style={styles.header}>
            <View style={styles.side}>
                {leading !== 'none' && (
                    <IconButton
                        icon={leading === 'close' ? 'chevron-down' : 'chevron-back'}
                        accessibilityLabel={t('back')}
                        onPress={onBack ?? (() => router.back())}
                    />
                )}
            </View>
            <View style={styles.title}>
                {eyebrow && (
                    <AppText variant="overline" align="center">
                        {eyebrow}
                    </AppText>
                )}
                {titleText && titleLink ? (
                    <Pressable
                        accessibilityRole="link"
                        accessibilityLabel={titleLink.label}
                        onPress={titleLink.onPress}
                        hitSlop={10}
                        style={({ pressed }) => pressed && { opacity: 0.6 }}
                    >
                        {titleText}
                    </Pressable>
                ) : (
                    titleText
                )}
            </View>
            <View style={[styles.side, styles.trailing]}>{trailing}</View>
        </View>
    )
}

type SectionHeaderProps = {
    title: string
    actionLabel?: string
    onAction?: () => void
    style?: StyleProp<ViewStyle>
}

/** Serif section title with an optional "see all" link, like the home page sections. */
export const SectionHeader = ({ title, actionLabel, onAction, style }: SectionHeaderProps) => {
    const { colors } = useTheme()
    return (
        <View style={[styles.section, style]}>
            <AppText variant="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
                {title}
            </AppText>
            {actionLabel && onAction && (
                <Pressable onPress={onAction} hitSlop={8} accessibilityRole="link">
                    {({ pressed }) => (
                        <AppText
                            variant="caption"
                            style={{
                                color: pressed ? colors.primary : colors.foreground,
                                textDecorationLine: 'underline',
                            }}
                        >
                            {actionLabel}
                        </AppText>
                    )}
                </Pressable>
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: SCREEN_PADDING - 4,
        paddingVertical: 8,
        gap: 8,
    },
    side: { minWidth: 40, flexDirection: 'row', alignItems: 'center', gap: 8 },
    trailing: { justifyContent: 'flex-end' },
    title: { flex: 1, alignItems: 'center' },
    section: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 12,
        marginBottom: 14,
    },
})
