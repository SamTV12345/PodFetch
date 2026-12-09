import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Alert } from 'react-native'
import { Button } from '@/components/ui/Button'
import { ListCard, ListRow } from '@/components/ui/Card'
import { useStore } from '@/store/store'
import { Group } from './Group'

/** The connected server, cast devices and disconnecting. */
export const ServerSection = () => {
    const { t } = useTranslation()
    const serverUrl = useStore((state) => state.serverUrl)
    const offlineMode = useStore((state) => state.offlineMode)

    const disconnect = () =>
        Alert.alert(t('disconnect-confirm-title'), t('disconnect-confirm-message'), [
            { text: t('cancel'), style: 'cancel' },
            {
                text: t('disconnect'),
                style: 'destructive',
                onPress: () => {
                    const { clearAuth, clearServerUrl } = useStore.getState()
                    clearAuth()
                    clearServerUrl()
                    router.replace('/server-setup')
                },
            },
        ])

    return (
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
                onPress={disconnect}
                style={{ marginTop: 4 }}
            />
        </Group>
    )
}
