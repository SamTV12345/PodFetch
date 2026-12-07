import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { ListCard } from '@/components/ui/Card'
import { Badge, EmptyState, LoadingView } from '@/components/ui/Feedback'
import { SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'

const UsersScreen = () => {
    const { t, i18n } = useTranslation()
    const { colors } = useTheme()
    const serverUrl = useStore((state) => state.serverUrl)
    const basicAuthUsername = useStore((state) => state.basicAuthUsername)
    const [isDeleting, setIsDeleting] = useState<string | null>(null)

    const {
        data: users,
        isLoading,
        refetch,
    } = $api.useQuery(
        'get',
        '/api/v1/users',
        {},
        {
            enabled: !!serverUrl,
        },
    )

    const deleteUserMutation = $api.useMutation('delete', '/api/v1/users/{username}', {
        onSuccess: () => {
            Alert.alert(
                t('success', { defaultValue: 'Erfolg' }),
                t('user-deleted', { defaultValue: 'Benutzer wurde gelöscht.' }),
            )
            refetch()
            setIsDeleting(null)
        },
        onError: (error) => {
            console.error('Failed to delete user:', error)
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('delete-user-error', { defaultValue: 'Benutzer konnte nicht gelöscht werden.' }),
            )
            setIsDeleting(null)
        },
    })

    const handleDeleteUser = (username: string, userId: string) => {
        Alert.alert(
            t('delete-user-confirm-title', { defaultValue: 'Benutzer löschen?' }),
            t('delete-user-confirm-message', {
                defaultValue: `Möchtest du den Benutzer "${username}" wirklich löschen?`,
            }),
            [
                {
                    text: t('cancel'),
                    style: 'cancel',
                },
                {
                    text: t('delete', { defaultValue: 'Löschen' }),
                    style: 'destructive',
                    onPress: () => {
                        setIsDeleting(userId)
                        deleteUserMutation.mutate({
                            params: {
                                path: { username },
                            },
                        })
                    },
                },
            ],
        )
    }

    const roleLabel = (role: string) =>
        role === 'admin'
            ? t('role-admin', { defaultValue: 'Admin' })
            : role === 'uploader'
              ? t('role-readonly', { defaultValue: 'Lesemodus' })
              : t('role-user', { defaultValue: 'Benutzer' })

    return (
        <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content}>
            {isLoading ? (
                <LoadingView />
            ) : !users || users.length === 0 ? (
                <EmptyState
                    icon="people-outline"
                    title={t('no-users', { defaultValue: 'Keine Benutzer vorhanden.' })}
                />
            ) : (
                <ListCard>
                    {users.map((user) => {
                        const isCurrentUser = user.username === basicAuthUsername
                        const isReadOnly = user.role === 'admin' // ReadOnly users have 'uploader' role
                        const canDelete = !isCurrentUser && !isReadOnly

                        return (
                            <View key={user.id} style={styles.row}>
                                <View style={[styles.avatar, { backgroundColor: colors.muted }]}>
                                    <AppText variant="heading" style={{ fontSize: 16 }}>
                                        {user.username.slice(0, 1).toUpperCase()}
                                    </AppText>
                                </View>
                                <View style={{ flex: 1, gap: 4 }}>
                                    <AppText variant="bodyStrong" numberOfLines={1}>
                                        {user.username}
                                    </AppText>
                                    <View style={styles.badges}>
                                        <Badge
                                            tone={user.role === 'admin' ? 'primary' : 'neutral'}
                                            label={roleLabel(user.role)}
                                        />
                                        {isCurrentUser && (
                                            <Badge tone="success" label={t('you', { defaultValue: 'Du' })} />
                                        )}
                                    </View>
                                    <AppText variant="caption" style={{ fontSize: 12 }}>
                                        {t('created-at', { defaultValue: 'Erstellt' })}:{' '}
                                        {new Date(user.createdAt).toLocaleDateString(i18n.language)}
                                        {isReadOnly
                                            ? ` · ${t('managed-by-config', { defaultValue: 'Wird durch Konfiguration verwaltet' })}`
                                            : ''}
                                    </AppText>
                                </View>
                                {canDelete ? (
                                    <IconButton
                                        icon="trash-outline"
                                        variant="ghost"
                                        iconSize={18}
                                        color={colors.destructive}
                                        accessibilityLabel={t('delete', { defaultValue: 'Löschen' })}
                                        onPress={() => handleDeleteUser(user.username, user.id)}
                                        loading={isDeleting === user.id}
                                    />
                                ) : (
                                    <IconButton
                                        icon="lock-closed-outline"
                                        variant="ghost"
                                        iconSize={18}
                                        color={colors.subtleForeground}
                                        accessibilityLabel={t('managed-by-config')}
                                        disabled
                                    />
                                )}
                            </View>
                        )
                    })}
                </ListCard>
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    content: {
        paddingHorizontal: SCREEN_PADDING,
        paddingTop: 12,
        paddingBottom: 40,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
    },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    badges: {
        flexDirection: 'row',
        gap: 6,
    },
})

export default UsersScreen
