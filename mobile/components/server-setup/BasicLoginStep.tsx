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
    // Asked for once the password was right and the account has two-factor login on.
    const [totpCode, setTotpCode] = useState<string | null>(null)
    const login = useBasicLogin(server)
    const needsCode = totpCode !== null || setupErrorKey(login.error, '') === 'totp-required'
    const submit = () =>
        login.mutate(
            { username, password, totpCode: totpCode ?? undefined },
            {
                onError: (error) => {
                    if (setupErrorKey(error, '') === 'totp-required') setTotpCode('')
                },
            },
        )

    return (
        <>
            <AuthHeading title={t('login')} subtitle={t('basic-auth-description')} />
            {login.error && !(needsCode && setupErrorKey(login.error, '') === 'totp-required') ? (
                <Notice tone="destructive" message={t(setupErrorKey(login.error, 'auth-failed'))} />
            ) : null}
            {needsCode ? (
                <TextField
                    label={t('totp-code')}
                    hint={t('totp-code-hint')}
                    placeholder="123456"
                    value={totpCode ?? ''}
                    onChangeText={(text) => {
                        setTotpCode(text)
                        login.reset()
                    }}
                    autoFocus
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    returnKeyType="go"
                    onSubmitEditing={submit}
                />
            ) : (
                <>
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
                </>
            )}
            <Button label={t('login')} onPress={submit} loading={login.isPending} style={{ marginTop: 4 }} />
        </>
    )
}
