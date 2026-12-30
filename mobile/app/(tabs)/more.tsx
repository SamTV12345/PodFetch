import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet } from 'react-native'
import { AccountSection } from '@/components/settings/AccountSection'
import { AdminSection } from '@/components/settings/AdminSection'
import { Group } from '@/components/settings/Group'
import { OfflineSection } from '@/components/settings/OfflineSection'
import { ServerSection } from '@/components/settings/ServerSection'
import { SkipSection } from '@/components/settings/SkipSection'
import { AppText } from '@/components/ui/AppText'
import { ListCard, ListRow } from '@/components/ui/Card'
import { Screen } from '@/components/ui/Screen'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { type ThemePreference, useStore } from '@/store/store'

/** The downloads, and below them the settings of the app and the account. */
export default function MoreScreen() {
    const { t } = useTranslation()
    const { contentPaddingBottom } = useAudioPlayerPadding()
    const authType = useStore((state) => state.authType)
    const userProfile = useStore((state) => state.userProfile)
    const userApiKey = useStore((state) => state.userApiKey)
    const themePreference = useStore((state) => state.themePreference)
    const setThemePreference = useStore((state) => state.setThemePreference)

    // Account management works with the basic-auth credentials.
    const account = authType === 'basic' ? userProfile : null

    return (
        <Screen>
            <ScrollView contentContainerStyle={[styles.content, { paddingBottom: contentPaddingBottom }]}>
                <AppText variant="display" accessibilityRole="header">
                    {t('more')}
                </AppText>

                <ListCard>
                    <ListRow
                        icon="arrow-down-circle-outline"
                        title={t('downloads')}
                        subtitle={t('downloads-on-device')}
                        onPress={() => router.push('/downloads')}
                    />
                </ListCard>

                {account && <AccountSection profile={account} apiKey={userApiKey} />}

                <Group label={t('theme')}>
                    <SegmentedControl<ThemePreference>
                        value={themePreference}
                        onChange={setThemePreference}
                        segments={[
                            { value: 'system', label: t('system'), icon: 'phone-portrait-outline' },
                            { value: 'light', label: t('light'), icon: 'sunny-outline' },
                            { value: 'dark', label: t('dark'), icon: 'moon-outline' },
                        ]}
                    />
                </Group>

                <SkipSection />

                <OfflineSection />

                {account?.role === 'admin' && <AdminSection />}

                <ServerSection />
            </ScrollView>
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: { paddingTop: 16, paddingHorizontal: SCREEN_PADDING, gap: 26 },
})
