import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'

export const OIDCButton = () => {
    const { t } = useTranslation()

    return (
        <CustomButtonPrimary
            className="justify-center w-full"
            onClick={() => {
                window.location.href = '../'
            }}
        >
            {t('oidc-login')}
        </CustomButtonPrimary>
    )
}
