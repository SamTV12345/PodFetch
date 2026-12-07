import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { radius, type Theme } from '@/constants/theme'
import { useThemedStyles } from '@/hooks/useTheme'

type SheetProps = {
    visible: boolean
    onClose: () => void
    title?: string
    /** Replaces the plain title row (e.g. the episode artwork and name). */
    header?: ReactNode
    children: ReactNode
    maxHeight?: `${number}%`
}

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        scrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
        sheet: {
            backgroundColor: colors.popover,
            borderTopLeftRadius: radius.xxl,
            borderTopRightRadius: radius.xxl,
            borderWidth: 1,
            borderBottomWidth: 0,
            borderColor: colors.border,
        },
        handle: {
            alignSelf: 'center',
            width: 36,
            height: 4,
            borderRadius: 2,
            backgroundColor: colors.input,
            marginTop: 8,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 18,
            paddingTop: 10,
            paddingBottom: 14,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.border,
        },
    })

/** A bottom sheet over a dimmed screen: player options, cast targets. */
export const Sheet = ({ visible, onClose, title, header, children, maxHeight = '85%' }: SheetProps) => {
    const { t } = useTranslation()
    const styles = useThemedStyles(makeStyles)
    const insets = useSafeAreaInsets()

    return (
        <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose} statusBarTranslucent>
            <Pressable
                style={styles.scrim}
                onPress={onClose}
                accessibilityLabel={t('close', { defaultValue: 'Close' })}
            >
                <Pressable
                    style={[styles.sheet, { maxHeight, paddingBottom: Math.max(insets.bottom, 16) }]}
                    onPress={(e) => e.stopPropagation()}
                >
                    <View style={styles.handle} />
                    <View style={styles.header}>
                        <View style={{ flex: 1 }}>
                            {header ?? (title ? <AppText variant="heading">{title}</AppText> : null)}
                        </View>
                        <IconButton
                            icon="close"
                            variant="ghost"
                            size={36}
                            accessibilityLabel={t('close', { defaultValue: 'Close' })}
                            onPress={onClose}
                        />
                    </View>
                    {children}
                </Pressable>
            </Pressable>
        </Modal>
    )
}
