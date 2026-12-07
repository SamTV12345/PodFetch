import { Ionicons } from '@expo/vector-icons'
import type { ComponentProps, ReactNode } from 'react'
import {
    ActivityIndicator,
    Pressable,
    type PressableProps,
    type StyleProp,
    StyleSheet,
    View,
    type ViewStyle,
} from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { CONTROL_HEIGHT, radius, type Theme } from '@/constants/theme'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'

export type IconName = ComponentProps<typeof Ionicons>['name']

/**
 * - primary: ochre, the one main action of a screen
 * - secondary: bordered card button
 * - ghost: text only, for low-key actions
 * - destructive: bordered, red text (the confirmation lives in an Alert)
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive'

type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
    label: string
    variant?: ButtonVariant
    icon?: IconName
    loading?: boolean
    size?: 'md' | 'sm'
    /** Stretch to the parent's width (default) or hug the label. */
    block?: boolean
    style?: StyleProp<ViewStyle>
}

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        base: {
            height: CONTROL_HEIGHT,
            borderRadius: radius.lg,
            paddingHorizontal: 16,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
        },
        sm: { height: 36, paddingHorizontal: 12, borderRadius: radius.md },
        primary: { backgroundColor: colors.primary },
        secondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.input },
        ghost: { backgroundColor: 'transparent' },
        destructive: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.input },
        pressed: { opacity: 0.85 },
        pressedSurface: { backgroundColor: colors.accent },
        disabled: { opacity: 0.5 },
    })

export const Button = ({
    label,
    variant = 'primary',
    icon,
    loading = false,
    size = 'md',
    block = true,
    disabled,
    style,
    ...rest
}: ButtonProps) => {
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const foreground =
        variant === 'primary'
            ? colors.primaryForeground
            : variant === 'destructive'
              ? colors.destructive
              : colors.foreground
    const isDisabled = disabled || loading

    return (
        <Pressable
            accessibilityRole="button"
            aria-disabled={!!isDisabled}
            aria-busy={loading}
            disabled={isDisabled}
            style={({ pressed }) => [
                styles.base,
                size === 'sm' && styles.sm,
                styles[variant],
                !block && { alignSelf: 'flex-start' },
                pressed && (variant === 'primary' ? styles.pressed : styles.pressedSurface),
                isDisabled && styles.disabled,
                style,
            ]}
            {...rest}
        >
            {loading ? (
                <ActivityIndicator size="small" color={foreground} />
            ) : (
                icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={foreground} />
            )}
            <AppText variant="label" style={{ color: foreground }} numberOfLines={1}>
                {label}
            </AppText>
        </Pressable>
    )
}

type IconButtonProps = Omit<PressableProps, 'style' | 'children'> & {
    icon: IconName
    /** Required: icon-only buttons need a name for screen readers. */
    accessibilityLabel: string
    variant?: 'outline' | 'ghost' | 'primary' | 'soft'
    size?: number
    iconSize?: number
    color?: string
    loading?: boolean
    style?: StyleProp<ViewStyle>
    children?: ReactNode
}

/** A square-ish icon button: bordered by default, like the web's IconButton. */
export const IconButton = ({
    icon,
    variant = 'outline',
    size = 40,
    iconSize,
    color,
    loading,
    disabled,
    style,
    children,
    ...rest
}: IconButtonProps) => {
    const { colors } = useTheme()
    const fg = color ?? (variant === 'primary' ? colors.primaryForeground : colors.foreground)
    const background =
        variant === 'primary'
            ? colors.primary
            : variant === 'outline'
              ? colors.card
              : variant === 'soft'
                ? colors.muted
                : 'transparent'

    return (
        <Pressable
            accessibilityRole="button"
            disabled={disabled || loading}
            hitSlop={size < 40 ? (40 - size) / 2 : undefined}
            style={({ pressed }) => [
                {
                    width: size,
                    height: size,
                    borderRadius: variant === 'primary' ? size / 2 : radius.lg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: background,
                    borderWidth: variant === 'outline' ? 1 : 0,
                    borderColor: colors.input,
                },
                pressed && (variant === 'primary' ? { opacity: 0.85 } : { backgroundColor: colors.accent }),
                disabled && { opacity: 0.5 },
                style,
            ]}
            {...rest}
        >
            {loading ? (
                <ActivityIndicator size="small" color={fg} />
            ) : (
                <View>
                    <Ionicons name={icon} size={iconSize ?? Math.round(size * 0.5)} color={fg} />
                    {children}
                </View>
            )}
        </Pressable>
    )
}
