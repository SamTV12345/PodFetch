import { Ionicons } from '@expo/vector-icons'
import { forwardRef, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import type { IconName } from '@/components/ui/Button'
import { CONTROL_HEIGHT, fonts, radius, type Theme } from '@/constants/theme'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        wrapper: { gap: 6 },
        field: {
            height: CONTROL_HEIGHT,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.input,
            backgroundColor: colors.field,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            gap: 8,
        },
        focused: { borderColor: colors.ring },
        invalid: { borderColor: colors.destructive },
        input: {
            flex: 1,
            height: '100%',
            color: colors.foreground,
            fontFamily: fonts.regular,
            fontSize: 15,
            paddingVertical: 0,
        },
    })

type TextFieldProps = TextInputProps & {
    label?: string
    error?: string | null
    hint?: string
    icon?: IconName
    /** Adds a show/hide toggle and hides the text by default. */
    password?: boolean
    trailing?: ReactNode
}

/** The 44 px bordered field, the same look as buttons and selects. */
export const TextField = forwardRef<TextInputInstance, TextFieldProps>(
    ({ label, error, hint, icon, password, trailing, style, onFocus, onBlur, ...rest }, ref) => {
        const { t } = useTranslation()
        const { colors } = useTheme()
        const styles = useThemedStyles(makeStyles)
        const [focused, setFocused] = useState(false)
        const [revealed, setRevealed] = useState(false)

        return (
            <View style={styles.wrapper}>
                {label && (
                    <AppText variant="label" tone="muted">
                        {label}
                    </AppText>
                )}
                <View style={[styles.field, focused && styles.focused, !!error && styles.invalid]}>
                    {icon && <Ionicons name={icon} size={18} color={colors.subtleForeground} />}
                    <TextInput
                        ref={ref}
                        style={[styles.input, style]}
                        placeholderTextColor={colors.subtleForeground}
                        selectionColor={colors.primary}
                        cursorColor={colors.primary}
                        secureTextEntry={password && !revealed}
                        onFocus={(e) => {
                            setFocused(true)
                            onFocus?.(e)
                        }}
                        onBlur={(e) => {
                            setFocused(false)
                            onBlur?.(e)
                        }}
                        accessibilityLabel={label ?? rest.placeholder}
                        {...rest}
                    />
                    {password && (
                        <Pressable
                            onPress={() => setRevealed((v) => !v)}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={t(revealed ? 'hide-password' : 'show-password')}
                        >
                            <Ionicons
                                name={revealed ? 'eye-off-outline' : 'eye-outline'}
                                size={20}
                                color={colors.mutedForeground}
                            />
                        </Pressable>
                    )}
                    {trailing}
                </View>
                {error ? (
                    <AppText variant="caption" tone="destructive">
                        {error}
                    </AppText>
                ) : hint ? (
                    <AppText variant="caption">{hint}</AppText>
                ) : null}
            </View>
        )
    },
)
TextField.displayName = 'TextField'
