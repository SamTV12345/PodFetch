import * as Clipboard from 'expo-clipboard'
import { useTranslation } from 'react-i18next'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { Button, IconButton } from '@/components/ui/Button'
import { fonts, radius } from '@/constants/theme'
import { useRegenerateApiKey } from '@/hooks/useAccount'
import { useTheme } from '@/hooks/useTheme'

/** The API key for protected media: shown, copied, and regenerated unless read-only. */
export const ApiKeySection = ({ apiKey, readOnly }: { apiKey: string; readOnly: boolean }) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const regenerate = useRegenerateApiKey()

    const copy = async () => {
        await Clipboard.setStringAsync(apiKey)
        Alert.alert(
            t('copied', { defaultValue: 'Kopiert' }),
            t('api-key-copied', { defaultValue: 'API-Key wurde in die Zwischenablage kopiert.' }),
        )
    }

    const confirmRegenerate = () =>
        Alert.alert(
            t('generate-api-key-title', { defaultValue: 'Neuen API-Key generieren?' }),
            t('generate-api-key-message', { defaultValue: 'Der alte API-Key wird ungültig. Möchtest du fortfahren?' }),
            [
                { text: t('cancel'), style: 'cancel' },
                {
                    text: t('generate', { defaultValue: 'Generieren' }),
                    onPress: () =>
                        regenerate.mutate(undefined, {
                            onSuccess: () =>
                                Alert.alert(
                                    t('success', { defaultValue: 'Erfolg' }),
                                    t('api-key-generated', { defaultValue: 'Neuer API-Key wurde generiert.' }),
                                ),
                            onError: () =>
                                Alert.alert(
                                    t('error', { defaultValue: 'Fehler' }),
                                    t('api-key-generation-failed', {
                                        defaultValue: 'API-Key konnte nicht generiert werden.',
                                    }),
                                ),
                        }),
                },
            ],
        )

    return (
        <View style={{ gap: 8 }}>
            <AppText variant="label" tone="muted">
                {t('api-key', { defaultValue: 'API-Key' })}
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[styles.keyBox, { backgroundColor: colors.muted }]}>
                    <Text
                        style={{ color: colors.foreground, fontSize: 13, fontFamily: fonts.mono }}
                        numberOfLines={1}
                        ellipsizeMode="middle"
                    >
                        {apiKey}
                    </Text>
                </View>
                <IconButton icon="copy-outline" accessibilityLabel={t('copied')} onPress={copy} />
            </View>
            <AppText variant="caption">
                {t('api-key-hint', {
                    defaultValue: 'Dieser Key wird für den Zugriff auf geschützte Medien verwendet.',
                })}
            </AppText>
            {!readOnly && (
                <Button
                    variant="ghost"
                    size="sm"
                    block={false}
                    icon="refresh"
                    label={t('generate-new-api-key', { defaultValue: 'Neuen API-Key generieren' })}
                    onPress={confirmRegenerate}
                    loading={regenerate.isPending}
                    style={{ paddingHorizontal: 0 }}
                />
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    keyBox: { flex: 1, height: 40, borderRadius: radius.lg, paddingHorizontal: 12, justifyContent: 'center' },
})
