import { useTranslation } from 'react-i18next'
import { ListCard, ListRow } from '@/components/ui/Card'
import type { AuthStep } from '@/utils/serverSetup'
import { AuthHeading } from './AuthHeading'

export const AuthChoiceStep = ({ onChoose }: { onChoose: (step: Exclude<AuthStep, 'auth-choice'>) => void }) => {
    const { t } = useTranslation()
    return (
        <>
            <AuthHeading title={t('auth-required')} subtitle={t('choose-auth-method')} />
            <ListCard>
                <ListRow
                    icon="person-outline"
                    title={t('login')}
                    subtitle={t('basic-auth-description')}
                    onPress={() => onChoose('basic-auth')}
                />
                <ListRow
                    icon="key-outline"
                    title={t('login-with-sso')}
                    subtitle={t('oidc-auth-description')}
                    onPress={() => onChoose('oidc')}
                />
            </ListCard>
        </>
    )
}
