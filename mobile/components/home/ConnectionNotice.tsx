import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/ui/Feedback'
import type { ServerProblem } from '@/hooks/useServerStatus'
import { useStore } from '@/store/store'

/** Tells the user the server needs a login or can't be reached; tapping starts the setup again. */
export const ConnectionNotice = ({ problem }: { problem: ServerProblem }) => {
    const { t } = useTranslation()
    const authRequired = problem === 'auth-required'

    const reconnect = () => {
        const { clearAuth, clearServerUrl } = useStore.getState()
        clearAuth()
        clearServerUrl()
        router.replace('/server-setup')
    }

    return (
        <Notice
            tone={authRequired ? 'warning' : 'destructive'}
            icon={authRequired ? 'lock-closed-outline' : 'cloud-offline-outline'}
            title={
                authRequired
                    ? t('auth-required-banner-title', { defaultValue: 'Anmeldung erforderlich' })
                    : t('connection-error-title', { defaultValue: 'Verbindungsfehler' })
            }
            message={
                authRequired
                    ? t('auth-required-banner-message', {
                          defaultValue: 'Der Server erfordert jetzt eine Anmeldung. Tippe hier um dich anzumelden.',
                      })
                    : t('connection-error-message', {
                          defaultValue: 'Verbindung zum Server fehlgeschlagen. Tippe hier um es erneut zu versuchen.',
                      })
            }
            onPress={reconnect}
        />
    )
}
