import { useTranslation } from 'react-i18next'
import { Alert, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { Card, Divider } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Feedback'
import { useRefreshProfile } from '@/hooks/useAccount'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { ApiKeySection } from './ApiKeySection'
import { Group } from './Group'
import { PasswordForm } from './PasswordForm'

type Profile = components['schemas']['UserWithApiKey']

/** Who is logged in, with password change and API key. */
export const AccountSection = ({ profile, apiKey }: { profile: Profile; apiKey: string | null }) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const refresh = useRefreshProfile()
    const isAdmin = profile.role === 'admin'

    const reload = () =>
        refresh.mutate(undefined, {
            onSuccess: () =>
                Alert.alert(
                    t('success', { defaultValue: 'Erfolg' }),
                    t('profile-refreshed', { defaultValue: 'Profil wurde aktualisiert.' }),
                ),
            onError: () =>
                Alert.alert(
                    t('error', { defaultValue: 'Fehler' }),
                    t('profile-refresh-failed', { defaultValue: 'Profil konnte nicht aktualisiert werden.' }),
                ),
        })

    return (
        <Group label={t('account')}>
            <Card style={{ gap: 16 }}>
                <View style={styles.profile}>
                    <View style={[styles.avatar, { backgroundColor: colors.foreground }]}>
                        <AppText variant="heading" style={{ color: colors.background, fontSize: 18 }}>
                            {profile.username.slice(0, 1).toUpperCase()}
                        </AppText>
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                        <AppText variant="bodyStrong" numberOfLines={1}>
                            {profile.username}
                        </AppText>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                            <Badge
                                tone={isAdmin ? 'primary' : 'neutral'}
                                label={
                                    isAdmin
                                        ? t('role-admin', { defaultValue: 'Administrator' })
                                        : t('role-user', { defaultValue: 'Benutzer' })
                                }
                            />
                            {profile.readOnly && <Badge label={t('read-only', { defaultValue: 'Lesemodus' })} />}
                        </View>
                    </View>
                    {!profile.readOnly && (
                        <IconButton
                            icon="refresh"
                            accessibilityLabel={t('refresh')}
                            onPress={reload}
                            loading={refresh.isPending}
                        />
                    )}
                </View>

                {!profile.readOnly && (
                    <>
                        <Divider />
                        <PasswordForm />
                    </>
                )}

                {apiKey && (
                    <>
                        <Divider />
                        <ApiKeySection apiKey={apiKey} readOnly={profile.readOnly} />
                    </>
                )}
            </Card>
        </Group>
    )
}

const styles = StyleSheet.create({
    profile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
