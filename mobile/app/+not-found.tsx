import { router, Stack } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/Feedback'
import { SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'

export default function NotFoundScreen() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    return (
        <>
            <Stack.Screen options={{ title: t('not-found-title') }} />
            <View
                style={{
                    flex: 1,
                    justifyContent: 'center',
                    padding: SCREEN_PADDING,
                    backgroundColor: colors.background,
                }}
            >
                <EmptyState
                    icon="compass-outline"
                    title={t('not-found-title')}
                    message={t('not-found-body')}
                    action={<Button block={false} label={t('home')} onPress={() => router.replace('/')} />}
                />
            </View>
        </>
    )
}
