import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Feedback'
import { type FoundServer, setupErrorKey, useSsoLogin } from '@/hooks/useServerSetup'
import { AuthHeading } from './AuthHeading'

export const SsoLoginStep = ({ server }: { server: FoundServer }) => {
    const { t } = useTranslation()
    const login = useSsoLogin(server)

    return (
        <>
            <AuthHeading title={t('login-with-sso')} subtitle={t('oidc-auth-description')} />
            {login.error ? <Notice tone="destructive" message={t(setupErrorKey(login.error, 'oidc-failed'))} /> : null}
            <Button
                icon="key-outline"
                label={login.isPending ? t('logging-in') : t('login-with-sso')}
                onPress={() => login.mutate()}
                loading={login.isPending}
            />
        </>
    )
}
