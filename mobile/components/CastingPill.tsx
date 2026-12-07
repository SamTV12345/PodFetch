import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { Pressable, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { radius } from '@/constants/theme'
import { useCastControls } from '@/hooks/useCastSession'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'

export const CastingPill = () => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const castSession = useStore((s) => s.castSession)
    const castDeviceName = useStore((s) => s.castDeviceName)
    const { stopCasting, isPending } = useCastControls()

    if (!castSession) return null

    return (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.primarySoft,
                borderRadius: radius.full,
                paddingVertical: 5,
                paddingLeft: 12,
                paddingRight: 5,
                alignSelf: 'center',
                gap: 8,
                marginVertical: 6,
            }}
        >
            <MaterialCommunityIcons name="cast-connected" size={16} color={colors.primary} />
            <AppText variant="captionStrong" tone="primary" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('cast-casting-on', {
                    defaultValue: 'Casting on {{name}}',
                    name: castDeviceName ?? t('cast-device', { defaultValue: 'device' }),
                })}
            </AppText>
            <Pressable
                accessibilityRole="button"
                onPress={stopCasting}
                disabled={isPending}
                style={{
                    backgroundColor: colors.primary,
                    borderRadius: radius.full,
                    paddingVertical: 4,
                    paddingHorizontal: 10,
                    opacity: isPending ? 0.6 : 1,
                }}
            >
                <AppText variant="captionStrong" tone="onPrimary" style={{ fontSize: 11 }}>
                    {t('cast-stop', { defaultValue: 'Stop' })}
                </AppText>
            </Pressable>
        </View>
    )
}
