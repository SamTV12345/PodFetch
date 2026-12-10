import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/TextField'
import { type FoundServer, setupErrorKey, useFindServer } from '@/hooks/useServerSetup'
import { AuthHeading } from './AuthHeading'

export const ServerAddressStep = ({ onFound }: { onFound: (server: FoundServer) => void }) => {
    const { t } = useTranslation()
    const [address, setAddress] = useState('')
    const findServer = useFindServer(onFound)
    const connect = () => findServer.mutate(address)

    return (
        <>
            <AuthHeading title={t('server-url')} subtitle={t('server-setup-description')} />
            <TextField
                icon="globe-outline"
                placeholder={t('server-url-placeholder')}
                value={address}
                onChangeText={(text) => {
                    setAddress(text)
                    findServer.reset()
                }}
                error={findServer.error ? t(setupErrorKey(findServer.error, 'connection-failed')) : null}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                onSubmitEditing={connect}
            />
            <Button label={t('connect')} onPress={connect} loading={findServer.isPending} />
            <AppText variant="caption" align="center">
                {t('server-setup-help')}
            </AppText>
        </>
    )
}
