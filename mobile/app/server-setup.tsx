import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { AuthChoiceStep } from '@/components/server-setup/AuthChoiceStep'
import { BasicLoginStep } from '@/components/server-setup/BasicLoginStep'
import { ServerAddressStep } from '@/components/server-setup/ServerAddressStep'
import { SsoLoginStep } from '@/components/server-setup/SsoLoginStep'
import { AppText } from '@/components/ui/AppText'
import { BrandMark } from '@/components/ui/BrandMark'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Screen } from '@/components/ui/Screen'
import { SCREEN_PADDING } from '@/constants/theme'
import type { FoundServer } from '@/hooks/useServerSetup'
import { type AuthStep, authStepFor } from '@/utils/serverSetup'

/** First start: find the server, then log in the way it asks for. */
export default function ServerSetupScreen() {
    const { t } = useTranslation()
    const [server, setServer] = useState<FoundServer | null>(null)
    const [step, setStep] = useState<AuthStep | null>(null)

    const back = () => {
        setServer(null)
        setStep(null)
    }

    const content =
        server === null || step === null ? (
            <ServerAddressStep
                onFound={(found) => {
                    setServer(found)
                    setStep(authStepFor(found.config))
                }}
            />
        ) : step === 'auth-choice' ? (
            <AuthChoiceStep onChoose={setStep} />
        ) : step === 'basic-auth' ? (
            <BasicLoginStep server={server} />
        ) : (
            <SsoLoginStep server={server} />
        )

    return (
        <Screen edges={['top', 'bottom']}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
                {server && (
                    <View style={{ paddingHorizontal: SCREEN_PADDING, paddingTop: 8 }}>
                        <Button
                            variant="ghost"
                            size="sm"
                            block={false}
                            icon="chevron-back"
                            label={t('back')}
                            onPress={back}
                            style={{ paddingHorizontal: 4 }}
                        />
                    </View>
                )}
                <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                    <View style={{ alignItems: 'center' }}>
                        <BrandMark size={34} />
                    </View>
                    <Card style={styles.card}>{content}</Card>
                    {server ? (
                        <AppText variant="caption" tone="subtle" align="center" numberOfLines={1}>
                            {server.url}
                        </AppText>
                    ) : null}
                </ScrollView>
            </KeyboardAvoidingView>
        </Screen>
    )
}

const styles = StyleSheet.create({
    scroll: {
        flexGrow: 1,
        justifyContent: 'center',
        paddingHorizontal: SCREEN_PADDING,
        paddingVertical: 24,
        gap: 28,
    },
    card: { gap: 14, padding: 22 },
})
