import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'

export type Credentials = { username: string; password: string }

type CredentialFieldsProps = {
    value: Credentials
    onChange: (value: Credentials) => void
    /** Signing in with an existing password, or choosing a new one. */
    purpose: 'sign-in' | 'new-account'
}

export const CredentialFields = ({ value, onChange, purpose }: CredentialFieldsProps) => {
    const { t } = useTranslation()

    return (
        <>
            <div className="flex flex-col gap-2">
                <label className="text-sm text-foreground" htmlFor="username">
                    {t('username')}
                </label>
                <CustomInput
                    autoComplete="username"
                    className="w-full"
                    id="username"
                    name="username"
                    placeholder={t('your-username')}
                    value={value.username}
                    onChange={(event) => onChange({ ...value, username: event.target.value })}
                    required
                />
            </div>
            <div className="flex flex-col gap-2">
                <label className="text-sm text-foreground" htmlFor="password">
                    {t('password')}
                </label>
                <CustomInput
                    autoComplete={purpose === 'sign-in' ? 'current-password' : 'new-password'}
                    className="w-full"
                    id="password"
                    name="password"
                    placeholder="••••••••"
                    type="password"
                    value={value.password}
                    onChange={(event) => onChange({ ...value, password: event.target.value })}
                    required
                />
            </div>
        </>
    )
}
