import { Ionicons } from '@expo/vector-icons'
import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import type { IconName } from '@/components/ui/Button'
import { radius, type Theme } from '@/constants/theme'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        notice: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 12,
            padding: 14,
            borderRadius: radius.xl,
            borderWidth: 1,
        },
        noticeText: { flex: 1, gap: 2 },
        empty: {
            alignItems: 'center',
            gap: 6,
            padding: 28,
            borderRadius: radius.xl,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.input,
            backgroundColor: colors.card,
        },
        emptyIcon: {
            width: 48,
            height: 48,
            borderRadius: radius.xl,
            backgroundColor: colors.muted,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 8,
        },
        badge: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: radius.sm,
            alignSelf: 'flex-start',
        },
        track: { height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
        fill: { height: '100%', borderRadius: 2, backgroundColor: colors.primary },
        center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
    })

export type NoticeTone = 'info' | 'warning' | 'destructive' | 'success'

type NoticeProps = {
    tone?: NoticeTone
    icon?: IconName
    title?: string
    message: string
    onPress?: () => void
    style?: StyleProp<ViewStyle>
}

/** An inline message: connection problems, offline mode, missing configuration. */
export const Notice = ({ tone = 'info', icon, title, message, onPress, style }: NoticeProps) => {
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const palette = {
        info: { bg: colors.card, border: colors.border, fg: colors.foreground, icon: colors.mutedForeground },
        warning: { bg: colors.primarySoft, border: colors.primarySoft, fg: colors.foreground, icon: colors.primary },
        destructive: {
            bg: colors.destructiveSoft,
            border: colors.destructiveSoft,
            fg: colors.destructive,
            icon: colors.destructive,
        },
        success: { bg: colors.successSoft, border: colors.successSoft, fg: colors.foreground, icon: colors.success },
    }[tone]
    const defaultIcon: IconName =
        tone === 'destructive'
            ? 'alert-circle-outline'
            : tone === 'warning'
              ? 'warning-outline'
              : tone === 'success'
                ? 'checkmark-circle-outline'
                : 'information-circle-outline'

    const body = (
        <>
            <Ionicons name={icon ?? defaultIcon} size={20} color={palette.icon} />
            <View style={styles.noticeText}>
                {title && (
                    <AppText variant="bodyStrong" style={{ color: palette.fg, fontSize: 14 }}>
                        {title}
                    </AppText>
                )}
                <AppText
                    variant="caption"
                    style={{ color: tone === 'destructive' ? palette.fg : colors.mutedForeground }}
                >
                    {message}
                </AppText>
            </View>
            {onPress && (
                <Ionicons name="chevron-forward" size={16} color={palette.icon} style={{ alignSelf: 'center' }} />
            )}
        </>
    )

    const containerStyle = [styles.notice, { backgroundColor: palette.bg, borderColor: palette.border }, style]

    if (onPress) {
        return (
            <Pressable
                accessibilityRole="button"
                onPress={onPress}
                style={({ pressed }) => [containerStyle, pressed && { opacity: 0.8 }]}
            >
                {body}
            </Pressable>
        )
    }
    return <View style={containerStyle}>{body}</View>
}

type EmptyStateProps = {
    icon: IconName
    title: string
    message?: string
    action?: ReactNode
    style?: StyleProp<ViewStyle>
}

/** The dashed card of an empty list, like the web's EmptyState. */
export const EmptyState = ({ icon, title, message, action, style }: EmptyStateProps) => {
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    return (
        <View style={[styles.empty, style]}>
            <View style={styles.emptyIcon}>
                <Ionicons name={icon} size={22} color={colors.mutedForeground} />
            </View>
            <AppText variant="bodyStrong" align="center">
                {title}
            </AppText>
            {message && (
                <AppText variant="caption" align="center">
                    {message}
                </AppText>
            )}
            {action && <View style={{ marginTop: 12, alignSelf: 'stretch', alignItems: 'center' }}>{action}</View>}
        </View>
    )
}

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'destructive'

export const Badge = ({ label, tone = 'neutral', icon }: { label: string; tone?: BadgeTone; icon?: IconName }) => {
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const { bg, fg } = {
        neutral: { bg: colors.muted, fg: colors.mutedForeground },
        primary: { bg: colors.primarySoft, fg: colors.primary },
        success: { bg: colors.successSoft, fg: colors.success },
        destructive: { bg: colors.destructiveSoft, fg: colors.destructive },
    }[tone]
    return (
        <View style={[styles.badge, { backgroundColor: bg }]}>
            {icon && <Ionicons name={icon} size={11} color={fg} />}
            <AppText variant="captionStrong" style={{ color: fg, fontSize: 11 }}>
                {label}
            </AppText>
        </View>
    )
}

/** Listening progress: a thin ochre bar on a border-colored track. */
export const ProgressBar = ({ percent, style }: { percent: number; style?: StyleProp<ViewStyle> }) => {
    const styles = useThemedStyles(makeStyles)
    const clamped = Math.max(0, Math.min(100, percent))
    return (
        <View
            style={[styles.track, style]}
            // Without it a screen reader skips the bar: a plain View is not an accessibility element.
            accessible
            accessibilityRole="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(clamped)}
        >
            <View style={[styles.fill, { width: `${clamped}%` }]} />
        </View>
    )
}

export const LoadingView = ({ style }: { style?: StyleProp<ViewStyle> }) => {
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    return (
        <View style={[styles.center, style]}>
            <ActivityIndicator size="large" color={colors.primary} />
        </View>
    )
}
