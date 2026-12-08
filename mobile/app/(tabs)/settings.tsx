import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { type ReactNode, useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { fetchUserProfile, generateNewApiKey, updateUserProfile } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Button, IconButton } from '@/components/ui/Button'
import { Card, Divider, ListCard, ListRow } from '@/components/ui/Card'
import { Badge, Notice } from '@/components/ui/Feedback'
import { Screen } from '@/components/ui/Screen'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { TextField } from '@/components/ui/TextField'
import { fonts, radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useTheme } from '@/hooks/useTheme'
import { type ThemePreference, useStore } from '@/store/store'

/** An uppercase label over a group of settings, like the web sidebar's groups. */
const Group = ({ label, children }: { label: string; children: ReactNode }) => (
    <View style={{ gap: 8 }}>
        <AppText variant="overline" style={{ paddingHorizontal: 4 }}>
            {label}
        </AppText>
        {children}
    </View>
)

const SettingsScreen = () => {
    const { t } = useTranslation()
    const router = useRouter()
    const { colors } = useTheme()
    const serverUrl = useStore((state) => state.serverUrl)
    const clearServerUrl = useStore((state) => state.clearServerUrl)
    const clearAuth = useStore((state) => state.clearAuth)
    const { contentPaddingBottom } = useAudioPlayerPadding()
    const offlineMode = useStore((state) => state.offlineMode)
    const toggleOfflineMode = useStore((state) => state.toggleOfflineMode)
    const themePreference = useStore((state) => state.themePreference)
    const setThemePreference = useStore((state) => state.setThemePreference)
    const authType = useStore((state) => state.authType)
    const userProfile = useStore((state) => state.userProfile)
    const userApiKey = useStore((state) => state.userApiKey)
    const setUserProfile = useStore((state) => state.setUserProfile)
    const basicAuthUsername = useStore((state) => state.basicAuthUsername)
    const basicAuthPassword = useStore((state) => state.basicAuthPassword)
    const setBasicAuthPassword = useStore((state) => state.setBasicAuthPassword)

    const [isRefreshing, setIsRefreshing] = useState(false)
    const [showPasswordChange, setShowPasswordChange] = useState(false)
    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [isUpdating, setIsUpdating] = useState(false)

    const handleRefreshProfile = useCallback(async () => {
        if (!serverUrl || !basicAuthUsername || !basicAuthPassword) return

        setIsRefreshing(true)
        try {
            const profile = await fetchUserProfile(serverUrl, basicAuthUsername, basicAuthPassword)
            if (profile) {
                setUserProfile(profile)
                Alert.alert(
                    t('success', { defaultValue: 'Erfolg' }),
                    t('profile-refreshed', { defaultValue: 'Profil wurde aktualisiert.' }),
                )
            } else {
                Alert.alert(
                    t('error', { defaultValue: 'Fehler' }),
                    t('profile-refresh-failed', { defaultValue: 'Profil konnte nicht aktualisiert werden.' }),
                )
            }
        } finally {
            setIsRefreshing(false)
        }
    }, [serverUrl, basicAuthUsername, basicAuthPassword, setUserProfile, t])

    const handleChangePassword = useCallback(async () => {
        if (!newPassword || !confirmPassword) {
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('password-required', { defaultValue: 'Bitte gib ein neues Passwort ein.' }),
            )
            return
        }

        if (newPassword !== confirmPassword) {
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('passwords-no-match', { defaultValue: 'Die Passwörter stimmen nicht überein.' }),
            )
            return
        }

        if (!serverUrl || !basicAuthUsername || !basicAuthPassword) return

        setIsUpdating(true)
        try {
            const updatedProfile = await updateUserProfile(serverUrl, basicAuthUsername, basicAuthPassword, {
                username: basicAuthUsername,
                password: newPassword,
            })

            if (updatedProfile) {
                setUserProfile(updatedProfile)
                setBasicAuthPassword(newPassword)
                setNewPassword('')
                setConfirmPassword('')
                setShowPasswordChange(false)
                Alert.alert(
                    t('success', { defaultValue: 'Erfolg' }),
                    t('password-changed', { defaultValue: 'Passwort wurde geändert.' }),
                )
            } else {
                Alert.alert(
                    t('error', { defaultValue: 'Fehler' }),
                    t('password-change-failed', { defaultValue: 'Passwort konnte nicht geändert werden.' }),
                )
            }
        } finally {
            setIsUpdating(false)
        }
    }, [
        newPassword,
        confirmPassword,
        serverUrl,
        basicAuthUsername,
        basicAuthPassword,
        setUserProfile,
        setBasicAuthPassword,
        t,
    ])

    const handleGenerateNewApiKey = useCallback(() => {
        Alert.alert(
            t('generate-api-key-title', { defaultValue: 'Neuen API-Key generieren?' }),
            t('generate-api-key-message', { defaultValue: 'Der alte API-Key wird ungültig. Möchtest du fortfahren?' }),
            [
                {
                    text: t('cancel'),
                    style: 'cancel',
                },
                {
                    text: t('generate', { defaultValue: 'Generieren' }),
                    onPress: async () => {
                        if (!serverUrl || !basicAuthUsername || !basicAuthPassword) return

                        setIsUpdating(true)
                        try {
                            const newApiKey = generateNewApiKey()
                            const updatedProfile = await updateUserProfile(
                                serverUrl,
                                basicAuthUsername,
                                basicAuthPassword,
                                {
                                    username: basicAuthUsername,
                                    apiKey: newApiKey,
                                },
                            )

                            if (updatedProfile) {
                                setUserProfile(updatedProfile)
                                Alert.alert(
                                    t('success', { defaultValue: 'Erfolg' }),
                                    t('api-key-generated', { defaultValue: 'Neuer API-Key wurde generiert.' }),
                                )
                            } else {
                                Alert.alert(
                                    t('error', { defaultValue: 'Fehler' }),
                                    t('api-key-generation-failed', {
                                        defaultValue: 'API-Key konnte nicht generiert werden.',
                                    }),
                                )
                            }
                        } finally {
                            setIsUpdating(false)
                        }
                    },
                },
            ],
        )
    }, [serverUrl, basicAuthUsername, basicAuthPassword, setUserProfile, t])

    const handleDisconnect = () => {
        Alert.alert(t('disconnect-confirm-title'), t('disconnect-confirm-message'), [
            {
                text: t('cancel'),
                style: 'cancel',
            },
            {
                text: t('disconnect'),
                style: 'destructive',
                onPress: () => {
                    clearAuth()
                    clearServerUrl()
                    router.replace('/server-setup')
                },
            },
        ])
    }

    const handleCopyApiKey = async () => {
        if (userApiKey) {
            await Clipboard.setStringAsync(userApiKey)
            Alert.alert(
                t('copied', { defaultValue: 'Kopiert' }),
                t('api-key-copied', { defaultValue: 'API-Key wurde in die Zwischenablage kopiert.' }),
            )
        }
    }

    const isAdmin = authType === 'basic' && userProfile?.role === 'admin'

    return (
        <Screen>
            <ScrollView contentContainerStyle={[styles.content, { paddingBottom: contentPaddingBottom }]}>
                <AppText variant="display" accessibilityRole="header">
                    {t('settings')}
                </AppText>

                {/* Account */}
                {authType === 'basic' && userProfile && (
                    <Group label={t('account')}>
                        <Card style={{ gap: 16 }}>
                            <View style={styles.profile}>
                                <View style={[styles.avatar, { backgroundColor: colors.foreground }]}>
                                    <AppText variant="heading" style={{ color: colors.background, fontSize: 18 }}>
                                        {userProfile.username.slice(0, 1).toUpperCase()}
                                    </AppText>
                                </View>
                                <View style={{ flex: 1, gap: 4 }}>
                                    <AppText variant="bodyStrong" numberOfLines={1}>
                                        {userProfile.username}
                                    </AppText>
                                    <View style={{ flexDirection: 'row', gap: 6 }}>
                                        <Badge
                                            tone={userProfile.role === 'admin' ? 'primary' : 'neutral'}
                                            label={
                                                userProfile.role === 'admin'
                                                    ? t('role-admin', { defaultValue: 'Administrator' })
                                                    : t('role-user', { defaultValue: 'Benutzer' })
                                            }
                                        />
                                        {userProfile.readOnly && (
                                            <Badge label={t('read-only', { defaultValue: 'Lesemodus' })} />
                                        )}
                                    </View>
                                </View>
                                {!userProfile.readOnly && (
                                    <IconButton
                                        icon="refresh"
                                        accessibilityLabel={t('refresh')}
                                        onPress={handleRefreshProfile}
                                        loading={isRefreshing}
                                    />
                                )}
                            </View>

                            {/* Password Change Section - nur wenn nicht readOnly */}
                            {!userProfile.readOnly && (
                                <>
                                    <Divider />
                                    {!showPasswordChange ? (
                                        <Button
                                            variant="secondary"
                                            icon="key-outline"
                                            label={t('change-password', { defaultValue: 'Passwort ändern' })}
                                            onPress={() => setShowPasswordChange(true)}
                                        />
                                    ) : (
                                        <View style={{ gap: 12 }}>
                                            <AppText variant="heading">
                                                {t('change-password', { defaultValue: 'Passwort ändern' })}
                                            </AppText>
                                            <TextField
                                                password
                                                placeholder={t('new-password', { defaultValue: 'Neues Passwort' })}
                                                value={newPassword}
                                                onChangeText={setNewPassword}
                                            />
                                            <TextField
                                                password
                                                placeholder={t('confirm-password', {
                                                    defaultValue: 'Passwort bestätigen',
                                                })}
                                                value={confirmPassword}
                                                onChangeText={setConfirmPassword}
                                            />
                                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                                <Button
                                                    variant="secondary"
                                                    style={{ flex: 1 }}
                                                    label={t('cancel')}
                                                    onPress={() => {
                                                        setShowPasswordChange(false)
                                                        setNewPassword('')
                                                        setConfirmPassword('')
                                                    }}
                                                />
                                                <Button
                                                    style={{ flex: 1 }}
                                                    label={t('save', { defaultValue: 'Speichern' })}
                                                    onPress={handleChangePassword}
                                                    loading={isUpdating}
                                                />
                                            </View>
                                        </View>
                                    )}
                                </>
                            )}

                            {/* API Key */}
                            {userApiKey && (
                                <>
                                    <Divider />
                                    <View style={{ gap: 8 }}>
                                        <AppText variant="label" tone="muted">
                                            {t('api-key', { defaultValue: 'API-Key' })}
                                        </AppText>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                            <View style={[styles.keyBox, { backgroundColor: colors.muted }]}>
                                                <Text
                                                    style={{
                                                        color: colors.foreground,
                                                        fontSize: 13,
                                                        fontFamily: fonts.mono,
                                                    }}
                                                    numberOfLines={1}
                                                    ellipsizeMode="middle"
                                                >
                                                    {userApiKey}
                                                </Text>
                                            </View>
                                            <IconButton
                                                icon="copy-outline"
                                                accessibilityLabel={t('copied')}
                                                onPress={handleCopyApiKey}
                                            />
                                        </View>
                                        <AppText variant="caption">
                                            {t('api-key-hint', {
                                                defaultValue:
                                                    'Dieser Key wird für den Zugriff auf geschützte Medien verwendet.',
                                            })}
                                        </AppText>
                                        {!userProfile.readOnly && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                block={false}
                                                icon="refresh"
                                                label={t('generate-new-api-key', {
                                                    defaultValue: 'Neuen API-Key generieren',
                                                })}
                                                onPress={handleGenerateNewApiKey}
                                                loading={isUpdating}
                                                style={{ paddingHorizontal: 0 }}
                                            />
                                        )}
                                    </View>
                                </>
                            )}
                        </Card>
                    </Group>
                )}

                {/* Appearance */}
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

                {/* Offline */}
                <Group label={t('offline-mode', { defaultValue: 'Offline-Modus' })}>
                    <ListCard>
                        <ListRow
                            icon={offlineMode ? 'cloud-offline-outline' : 'cloud-done-outline'}
                            iconColor={offlineMode ? colors.primary : undefined}
                            title={t('offline-mode', { defaultValue: 'Offline-Modus' })}
                            subtitle={t('offline-mode-description', {
                                defaultValue: 'Nur heruntergeladene Inhalte anzeigen',
                            })}
                            trailing={
                                <Switch
                                    value={offlineMode}
                                    onValueChange={toggleOfflineMode}
                                    trackColor={{ false: colors.input, true: colors.primary }}
                                    thumbColor={colors.card}
                                    ios_backgroundColor={colors.input}
                                    accessibilityLabel={t('offline-mode', { defaultValue: 'Offline-Modus' })}
                                />
                            }
                        />
                    </ListCard>
                    {offlineMode && (
                        <Notice
                            tone="warning"
                            message={t('offline-mode-active-hint', {
                                defaultValue:
                                    'Du siehst nur heruntergeladene Episoden. Wiedergabe-Fortschritt wird lokal gespeichert und bei nächster Verbindung synchronisiert.',
                            })}
                        />
                    )}
                </Group>

                {/* Administration */}
                {isAdmin && (
                    <Group label={t('admin-functions', { defaultValue: 'Administrator-Funktionen' })}>
                        {offlineMode && (
                            <Notice
                                tone="warning"
                                message={t('admin-offline-warning', {
                                    defaultValue:
                                        'Im Offline-Modus sind Admin-Funktionen nicht verfügbar. Bitte verbinde dich mit dem Server.',
                                })}
                            />
                        )}
                        <ListCard>
                            <ListRow
                                icon="add-circle-outline"
                                title={t('add-podcast', { defaultValue: 'Podcast hinzufügen' })}
                                subtitle={t('add-podcast-description', {
                                    defaultValue: 'Suche oder importiere neue Podcasts',
                                })}
                                onPress={() => router.push('/add-podcast')}
                                disabled={offlineMode}
                            />
                            <ListRow
                                icon="mic-outline"
                                title={t('manage-podcasts', { defaultValue: 'Podcasts verwalten' })}
                                subtitle={t('manage-podcasts-description', {
                                    defaultValue: 'Podcasts verwalten und aktualisieren',
                                })}
                                onPress={() => router.push('/managePodcasts')}
                                disabled={offlineMode}
                            />
                            <ListRow
                                icon="people-outline"
                                title={t('manage-users', { defaultValue: 'Benutzer verwalten' })}
                                subtitle={t('manage-users-description', {
                                    defaultValue: 'Alle Benutzer anzeigen und verwalten',
                                })}
                                onPress={() => router.push('/users')}
                                disabled={offlineMode}
                            />
                            <ListRow
                                icon="mail-outline"
                                title={t('manage-invites', { defaultValue: 'Einladungen verwalten' })}
                                subtitle={t('manage-invites-description', {
                                    defaultValue: 'Neue Benutzer einladen und Einladungen verwalten',
                                })}
                                onPress={() => router.push('/invites')}
                                disabled={offlineMode}
                            />
                        </ListCard>
                    </Group>
                )}

                {/* Server and casting */}
                <Group label={t('connected-server')}>
                    <ListCard>
                        <ListRow icon="server-outline" title={serverUrl || t('not-connected')} />
                        <ListRow
                            icon="tv-outline"
                            title={t('cast-devices', { defaultValue: 'Cast devices' })}
                            subtitle={t('cast-devices-description', {
                                defaultValue: 'Manage Chromecast devices for streaming',
                            })}
                            onPress={() => router.push('/cast-devices')}
                            disabled={offlineMode}
                        />
                    </ListCard>
                    <Button
                        variant="destructive"
                        icon="power"
                        label={t('disconnect')}
                        onPress={handleDisconnect}
                        style={{ marginTop: 4 }}
                    />
                </Group>
            </ScrollView>
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: {
        paddingTop: 16,
        paddingHorizontal: SCREEN_PADDING,
        gap: 26,
    },
    profile: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    avatar: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
    },
    keyBox: {
        flex: 1,
        height: 40,
        borderRadius: radius.lg,
        paddingHorizontal: 12,
        justifyContent: 'center',
    },
})

export default SettingsScreen
