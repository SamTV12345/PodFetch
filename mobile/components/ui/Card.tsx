import { Ionicons } from '@expo/vector-icons'
import { Children, Fragment, isValidElement, type ReactNode } from 'react'
import { Pressable, type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import type { IconName } from '@/components/ui/Button'
import { radius, type Theme } from '@/constants/theme'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        card: {
            backgroundColor: colors.card,
            borderRadius: radius.xl,
            borderWidth: 1,
            borderColor: colors.border,
        },
        padded: { padding: 16 },
        divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 12,
            minHeight: 56,
        },
        rowIcon: {
            width: 34,
            height: 34,
            borderRadius: radius.md,
            backgroundColor: colors.muted,
            alignItems: 'center',
            justifyContent: 'center',
        },
        rowText: { flex: 1, gap: 2 },
    })

type CardProps = ViewProps & { padded?: boolean }

/** Paper card with a hairline edge: the base of every panel. */
export const Card = ({ padded = true, style, ...rest }: CardProps) => {
    const styles = useThemedStyles(makeStyles)
    return <View style={[styles.card, padded && styles.padded, style]} {...rest} />
}

export const Divider = ({ style }: { style?: StyleProp<ViewStyle> }) => {
    const styles = useThemedStyles(makeStyles)
    return <View style={[styles.divider, style]} />
}

/** A card of rows separated by hairlines, like the web's ListCard. */
export const ListCard = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => {
    const styles = useThemedStyles(makeStyles)
    const items = Children.toArray(children).filter(isValidElement)
    return (
        <View style={[styles.card, { overflow: 'hidden' }, style]}>
            {items.map((child, index) => (
                <Fragment key={child.key ?? index}>
                    {index > 0 && <View testID="list-divider" style={styles.divider} />}
                    {child}
                </Fragment>
            ))}
        </View>
    )
}

type ListRowProps = {
    title: string
    subtitle?: string
    icon?: IconName
    iconColor?: string
    /** Something on the right instead of the chevron (a switch, a badge). */
    trailing?: ReactNode
    onPress?: () => void
    disabled?: boolean
    destructive?: boolean
    /** Show a chevron when the row navigates (default: when pressable and nothing trails). */
    chevron?: boolean
    style?: StyleProp<ViewStyle>
}

export const ListRow = ({
    title,
    subtitle,
    icon,
    iconColor,
    trailing,
    onPress,
    disabled,
    destructive,
    chevron,
    style,
}: ListRowProps) => {
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const showChevron = chevron ?? (!!onPress && !trailing)
    const titleColor = destructive ? colors.destructive : colors.foreground

    const content = (
        <>
            {icon && (
                <View style={[styles.rowIcon, destructive && { backgroundColor: colors.destructiveSoft }]}>
                    <Ionicons
                        name={icon}
                        size={18}
                        color={iconColor ?? (destructive ? colors.destructive : colors.mutedForeground)}
                    />
                </View>
            )}
            <View style={styles.rowText}>
                <AppText variant="label" style={{ color: titleColor, fontSize: 15 }} numberOfLines={1}>
                    {title}
                </AppText>
                {subtitle ? (
                    <AppText variant="caption" numberOfLines={2}>
                        {subtitle}
                    </AppText>
                ) : null}
            </View>
            {trailing}
            {showChevron && (
                <Ionicons
                    name={disabled ? 'lock-closed-outline' : 'chevron-forward'}
                    size={16}
                    color={colors.subtleForeground}
                />
            )}
        </>
    )

    if (!onPress) {
        return <View style={[styles.row, disabled && { opacity: 0.5 }, style]}>{content}</View>
    }

    return (
        <Pressable
            accessibilityRole="button"
            onPress={onPress}
            disabled={disabled}
            style={({ pressed }) => [
                styles.row,
                pressed && { backgroundColor: colors.accent },
                disabled && { opacity: 0.5 },
                style,
            ]}
        >
            {content}
        </Pressable>
    )
}
