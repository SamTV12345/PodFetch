import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Feedback'
import { TextField } from '@/components/ui/TextField'
import { type FoundServer, setupErrorKey, useBasicLogin } from '@/hooks/useServerSetup'
import { AuthHeading } from './AuthHeading'

export const BasicLoginStep = ({ server }: { server: FoundServer }) => {
    const { t } = useTranslation()
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const login = useBasicLogin(server)
    const submit = () => login.mutate({ username, password })

    return (
        <>
            <AuthHeading title={t('login')} subtitle={t('basic-auth-description')} />
            {login.error ? <Notice tone="destructive" message={t(setupErrorKey(login.error, 'auth-failed'))} /> : null}
            <TextField
                label={t('username')}
                placeholder={t('username-placeholder')}
                value={username}
                onChangeText={(text) => {
                    setUsername(text)
                    login.reset()
                }}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
            />
            <TextField
                label={t('password')}
                placeholder={t('password-placeholder')}
                value={password}
                onChangeText={(text) => {
                    setPassword(text)
                    login.reset()
                }}
                password
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={submit}
            />
            <Button label={t('login')} onPress={submit} loading={login.isPending} style={{ marginTop: 4 }} />
        </>
    )
}
