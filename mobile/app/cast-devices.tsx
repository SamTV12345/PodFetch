import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { Card, ListCard, ListRow } from '@/components/ui/Card'
import { Badge, LoadingView } from '@/components/ui/Feedback'
import { fonts, radius, SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'

type CastKind = 'chromecast_personal' | 'chromecast_shared'

const toCastKind = (kind: string): CastKind =>
    kind === 'chromecast_shared' ? 'chromecast_shared' : 'chromecast_personal'

const isOnline = (agentId?: string | null, lastSeenAt?: string | null): boolean => {
    if (!agentId) return false
    if (!lastSeenAt) return false
    const seen = Date.parse(lastSeenAt)
    if (Number.isNaN(seen)) return false
    // Consider online if heartbeat within last 60 seconds
    return Date.now() - seen < 60_000
}

const CastDevicesScreen = () => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const router = useRouter()
    const userProfile = useStore((s) => s.userProfile)
    const userApiKey = useStore((s) => s.userApiKey)
    const [isDiscovering, setIsDiscovering] = useState(false)

    const isAdmin = userProfile?.role === 'admin'

    const { data: devices, isLoading, refetch } = $api.useQuery('get', '/api/v1/cast/devices', {})

    const discoverMutation = $api.useMutation('post', '/api/v1/cast/devices/discover', {
        onSuccess: (data) => {
            setIsDiscovering(false)
            const count = data?.length ?? 0
            Alert.alert(
                t('cast-discover-title', { defaultValue: 'Discovery complete' }),
                t('cast-discover-message', {
                    defaultValue:
                        '{{count}} device(s) found on the LAN. Devices will appear here once an agent registers them.',
                    count,
                }),
            )
            refetch()
        },
        onError: () => {
            setIsDiscovering(false)
            Alert.alert(
                t('error', { defaultValue: 'Error' }),
                t('cast-discover-failed', { defaultValue: 'Discovery failed.' }),
            )
        },
    })

    const handleDiscover = useCallback(() => {
        setIsDiscovering(true)
        discoverMutation.mutate({})
    }, [discoverMutation])

    const handleCopyApiKey = useCallback(async () => {
        if (userApiKey) {
            await Clipboard.setStringAsync(userApiKey)
            Alert.alert(
                t('copied', { defaultValue: 'Copied' }),
                t('api-key-copied', { defaultValue: 'API key copied.' }),
            )
        }
    }, [userApiKey, t])

    return (
        <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content}>
            {isAdmin && (
                <Button
                    variant="secondary"
                    icon="scan-outline"
                    label={t('cast-discover', { defaultValue: "Discover devices on this server's LAN" })}
                    onPress={handleDiscover}
                    loading={isDiscovering}
                />
            )}

            {isLoading ? (
                <LoadingView />
            ) : !devices || devices.length === 0 ? (
                <Card style={{ gap: 12 }}>
                    <AppText variant="heading">{t('cast-empty-title', { defaultValue: 'No cast devices' })}</AppText>
                    <AppText variant="caption" style={{ lineHeight: 19 }}>
                        {t('cast-empty-explainer', {
                            defaultValue:
                                'Casting requires a PodFetch agent running on the same LAN as your Chromecast. Run the CLI on a device at home with:',
                        })}
                    </AppText>
                    <View style={[styles.code, { backgroundColor: colors.muted }]}>
                        <Text selectable style={{ color: colors.foreground, fontFamily: fonts.mono, fontSize: 12 }}>
                            podfetch --agent --remote URL --api-key YOUR_API_KEY
                        </Text>
                    </View>
                    <Button
                        variant="ghost"
                        size="sm"
                        block={false}
                        icon="key-outline"
                        label={
                            userApiKey
                                ? t('cast-copy-api-key', { defaultValue: 'Copy your API key' })
                                : t('cast-find-api-key', { defaultValue: 'Find your API key in Settings' })
                        }
                        onPress={() => {
                            if (userApiKey) {
                                handleCopyApiKey()
                            } else {
                                router.push('/(tabs)/settings')
                            }
                        }}
                        style={{ paddingHorizontal: 0 }}
                    />
                </Card>
            ) : (
                <ListCard>
                    {devices.map((device) => {
                        const online = isOnline(device.agent_id, device.last_seen_at)
                        const shared = toCastKind(device.kind) === 'chromecast_shared'
                        return (
                            <ListRow
                                key={device.chromecast_uuid}
                                icon="tv-outline"
                                iconColor={online ? colors.primary : undefined}
                                title={device.name}
                                subtitle={
                                    online
                                        ? t('online', { defaultValue: 'Online' })
                                        : t('offline', { defaultValue: 'Offline' })
                                }
                                trailing={
                                    <Badge
                                        tone={shared ? 'primary' : 'neutral'}
                                        label={
                                            shared
                                                ? t('cast-kind-shared', { defaultValue: 'Shared' })
                                                : t('cast-kind-personal', { defaultValue: 'Personal' })
                                        }
                                    />
                                }
                            />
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
        paddingBottom: 60,
        gap: 16,
    },
    code: {
        borderRadius: radius.md,
        padding: 12,
    },
})

export default CastDevicesScreen
