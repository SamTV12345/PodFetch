import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { Loading } from '@/components/Loading'
import { $api } from '@/lib/http'
import { AuthAlert, AuthLayout } from './AuthLayout'
import { CredentialFields, type Credentials } from './CredentialFields'
import { setAuth, setLogin } from './loginStorage'
import { OIDCButton } from './OIDCButton'
import { takeLoginError } from './oidc'

export const Login = () => {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const config = $api.useQuery('get', '/api/v1/sys/config').data
    const login = $api.useMutation('post', '/api/v1/login')
    const [credentials, setCredentials] = useState<Credentials>({ username: '', password: '' })
    const [rememberMe, setRememberMe] = useState(false)
    // An OIDC login that failed before the app was rendered (see app/bootstrapAuth.ts).
    const [alert, setAlert] = useState<string | undefined>(() => takeLoginError() ?? undefined)

    const submit = (event: FormEvent) => {
        event.preventDefault()
        setLogin({ rememberMe, loginType: 'basic' })
        login.mutate(
            { body: credentials },
            {
                onSuccess: () => {
                    setAuth(btoa(`${credentials.username}:${credentials.password}`))
                    navigate('/')
                },
                onError: (error) => setAlert(String(error)),
            },
        )
    }

    if (!config) {
        return <Loading />
    }

    const errorAlert = alert && <AuthAlert title={t('error-authenticating')} message={alert} />

    return (
        <AuthLayout title={t('sign-in')}>
            {config.basicAuth && (
                <form className="flex flex-col gap-6" onSubmit={submit}>
                    {errorAlert}
                    <CredentialFields value={credentials} onChange={setCredentials} purpose="sign-in" />
                    <div className="flex items-center">
                        <CustomCheckbox id="remember" name="rememberMe" value={rememberMe} onChange={setRememberMe} />
                        <label className="ml-2 text-sm text-muted-foreground" htmlFor="remember">
                            {t('remember-me')}
                        </label>
                    </div>
                    <CustomButtonPrimary className="self-end" type="submit" loading={login.isPending}>
                        {t('sign-in')}
                    </CustomButtonPrimary>
                </form>
            )}

            {config.oidcConfigured && config.oidcConfig && (
                <div className="flex flex-col gap-6">
                    {!config.basicAuth && errorAlert}
                    <OIDCButton />
                </div>
            )}
        </AuthLayout>
    )
}
