import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { Card, ListCard } from '@/components/ui/Card'
import { Badge, EmptyState, LoadingView } from '@/components/ui/Feedback'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { log } from '@/utils/log'

const InvitesScreen = () => {
    const { t, i18n } = useTranslation()
    const { colors } = useTheme()
    const serverUrl = useStore((state) => state.serverUrl)
    const [isDeleting, setIsDeleting] = useState<string | null>(null)
    const [showCreateInvite, setShowCreateInvite] = useState(false)
    const [newInviteRole, setNewInviteRole] = useState<'admin' | 'user'>('user')
    const [isCreating, setIsCreating] = useState(false)

    const {
        data: invites,
        isLoading,
        refetch,
    } = $api.useQuery(
        'get',
        '/api/v1/invites',
        {},
        {
            enabled: !!serverUrl,
        },
    )

    const createInviteMutation = $api.useMutation('post', '/api/v1/invites', {
        onSuccess: (data) => {
            if (data) {
                const inviteLink = `${serverUrl}/ui/invite/${data.id}`
                Clipboard.setStringAsync(inviteLink)
                Alert.alert(
                    t('success', { defaultValue: 'Erfolg' }),
                    t('invite-created-copied', {
                        defaultValue: 'Einladung wurde erstellt und Link in die Zwischenablage kopiert.',
                    }),
                )
                setShowCreateInvite(false)
                setNewInviteRole('user')
                refetch()
            }
            setIsCreating(false)
        },
        onError: (error) => {
            log.error('Failed to create invite:', error)
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('create-invite-error', { defaultValue: 'Einladung konnte nicht erstellt werden.' }),
            )
            setIsCreating(false)
        },
    })

    const handleCreateInvite = () => {
        setIsCreating(true)
        createInviteMutation.mutate({
            body: {
                role: newInviteRole,
                explicitConsent: false,
            },
        })
    }

    const deleteInviteMutation = $api.useMutation('delete', '/api/v1/invites/{invite_id}', {
        onSuccess: () => {
            Alert.alert(
                t('success', { defaultValue: 'Erfolg' }),
                t('invite-deleted', { defaultValue: 'Einladung wurde gelöscht.' }),
            )
            refetch()
            setIsDeleting(null)
        },
        onError: (error) => {
            log.error('Failed to delete invite:', error)
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('delete-invite-error', { defaultValue: 'Einladung konnte nicht gelöscht werden.' }),
            )
            setIsDeleting(null)
        },
    })

    const handleDeleteInvite = (inviteId: string) => {
        Alert.alert(
            t('delete-invite-confirm-title', { defaultValue: 'Einladung löschen?' }),
            t('delete-invite-confirm-message', { defaultValue: 'Möchtest du diese Einladung wirklich löschen?' }),
            [
                {
                    text: t('cancel'),
                    style: 'cancel',
                },
                {
                    text: t('delete', { defaultValue: 'Löschen' }),
                    style: 'destructive',
                    onPress: () => {
                        setIsDeleting(inviteId)
                        deleteInviteMutation.mutate({
                            params: {
                                path: { invite_id: inviteId },
                            },
                        })
                    },
                },
            ],
        )
    }

    const handleCopyInviteLink = async (inviteId: string) => {
        const inviteLink = `${serverUrl}/ui/invite/${inviteId}`
        await Clipboard.setStringAsync(inviteLink)
        Alert.alert(
            t('copied', { defaultValue: 'Kopiert' }),
            t('invite-link-copied', { defaultValue: 'Einladungslink wurde in die Zwischenablage kopiert.' }),
        )
    }

    const formatDate = (value: string) => new Date(value).toLocaleDateString(i18n.language)

    return (
        <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content}>
            {showCreateInvite ? (
                <Card style={{ gap: 14 }}>
                    <AppText variant="heading">
                        {t('create-invite', { defaultValue: 'Neue Einladung erstellen' })}
                    </AppText>
                    <View style={{ gap: 6 }}>
                        <AppText variant="label" tone="muted">
                            {t('role', { defaultValue: 'Rolle' })}
                        </AppText>
                        <SegmentedControl<'admin' | 'user'>
                            value={newInviteRole}
                            onChange={setNewInviteRole}
                            segments={[
                                {
                                    value: 'user',
                                    label: t('role-user', { defaultValue: 'Benutzer' }),
                                    icon: 'person-outline',
                                },
                                {
                                    value: 'admin',
                                    label: t('role-admin', { defaultValue: 'Admin' }),
                                    icon: 'shield-checkmark-outline',
                                },
                            ]}
                        />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                        <Button
                            variant="secondary"
                            style={{ flex: 1 }}
                            label={t('cancel')}
                            onPress={() => {
                                setShowCreateInvite(false)
                                setNewInviteRole('user')
                            }}
                        />
                        <Button
                            style={{ flex: 1 }}
                            label={t('create', { defaultValue: 'Erstellen' })}
                            onPress={handleCreateInvite}
                            loading={isCreating}
                        />
                    </View>
                </Card>
            ) : (
                <Button
                    icon="add"
                    label={t('create-invite', { defaultValue: 'Neue Einladung erstellen' })}
                    onPress={() => setShowCreateInvite(true)}
                />
            )}

            {isLoading ? (
                <LoadingView />
            ) : !invites || invites.length === 0 ? (
                <EmptyState
                    icon="mail-outline"
                    title={t('no-invites', { defaultValue: 'Keine Einladungen vorhanden.' })}
                />
            ) : (
                <ListCard>
                    {invites.map((invite) => {
                        const expired = new Date(invite.expiresAt) < new Date()
                        const accepted = !!invite.acceptedAt
                        const open = !expired && !accepted

                        return (
                            <View key={invite.id} style={styles.invite}>
                                <View style={styles.badges}>
                                    <Badge
                                        tone={invite.role === 'admin' ? 'primary' : 'neutral'}
                                        label={
                                            invite.role === 'admin'
                                                ? t('role-admin', { defaultValue: 'Admin' })
                                                : t('role-user', { defaultValue: 'Benutzer' })
                                        }
                                    />
                                    {accepted && (
                                        <Badge
                                            tone="success"
                                            icon="checkmark"
                                            label={t('accepted', { defaultValue: 'Akzeptiert' })}
                                        />
                                    )}
                                    {expired && !accepted && (
                                        <Badge
                                            tone="destructive"
                                            label={t('expired', { defaultValue: 'Abgelaufen' })}
                                        />
                                    )}
                                </View>
                                <AppText variant="caption" style={{ fontSize: 12 }}>
                                    {t('created-at', { defaultValue: 'Erstellt' })}: {formatDate(invite.createdAt)}
                                    {' · '}
                                    {accepted && invite.acceptedAt
                                        ? `${t('accepted-at', { defaultValue: 'Akzeptiert' })}: ${formatDate(invite.acceptedAt)}`
                                        : `${t('expires-at', { defaultValue: 'Läuft ab' })}: ${formatDate(invite.expiresAt)}`}
                                </AppText>

                                {accepted ? (
                                    <AppText variant="caption" tone="subtle" style={{ fontSize: 12 }}>
                                        {t('cannot-delete-accepted', { defaultValue: 'Kann nicht gelöscht werden' })}
                                    </AppText>
                                ) : (
                                    <View style={styles.actions}>
                                        {open && (
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                icon="copy-outline"
                                                label={t('copy-link', { defaultValue: 'Link kopieren' })}
                                                onPress={() => handleCopyInviteLink(invite.id)}
                                                style={{ flex: 1 }}
                                            />
                                        )}
                                        <Button
                                            size="sm"
                                            variant="destructive"
                                            icon="trash-outline"
                                            label={t('delete', { defaultValue: 'Löschen' })}
                                            onPress={() => handleDeleteInvite(invite.id)}
                                            loading={isDeleting === invite.id}
                                            block={!open}
                                            style={open ? undefined : { flex: 1 }}
                                        />
                                    </View>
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
        gap: 16,
    },
    invite: {
        padding: 14,
        gap: 8,
    },
    badges: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },
    actions: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 2,
    },
})

export default InvitesScreen
