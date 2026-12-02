import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { Loading } from '@/components/Loading'
import { useRequiredParam } from '@/hooks/useRequiredParam'
import { $api } from '@/lib/http'
import { formatTime } from '@/lib/time'
import { enqueueSnackbar } from '@/lib/toast'
import { AuthAlert, AuthLayout } from './AuthLayout'
import { CredentialFields, type Credentials } from './CredentialFields'

export const AcceptInvite = () => {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const inviteId = useRequiredParam('id')
    const inviteQuery = $api.useQuery(
        'get',
        '/api/v1/invites/{invite_id}',
        { params: { path: { invite_id: inviteId } } },
        { retry: false },
    )
    const createUser = $api.useMutation('post', '/api/v1/users/')
    const [credentials, setCredentials] = useState<Credentials>({ username: '', password: '' })

    if (inviteQuery.isPending) {
        return <Loading />
    }

    const invite = inviteQuery.data
    if (!invite) {
        return (
            <AuthLayout title={t('create-account')}>
                <AuthAlert title={t('error-occured')} message={t('invite-not-found')} />
            </AuthLayout>
        )
    }

    const submit = (event: FormEvent) => {
        event.preventDefault()
        createUser.mutate(
            { body: { ...credentials, inviteId } },
            {
                onSuccess: () => {
                    enqueueSnackbar(t('account-created'), { variant: 'success' })
                    navigate('/')
                },
                onError: () => enqueueSnackbar(t('password-too-weak'), { variant: 'error' }),
            },
        )
    }

    const details = [
        [t('role'), t(invite.role)],
        [t('explicit-content'), invite.explicitConsent ? t('yes') : t('no')],
        [t('invite-created'), formatTime(invite.createdAt)],
        [t('invite-expires-at'), formatTime(invite.expiresAt)],
    ]

    return (
        <AuthLayout title={t('create-account')}>
            <dl className="grid xs:grid-cols-2 gap-5 mb-10">
                {details.map(([term, description]) => (
                    <div key={term}>
                        <dt className="font-medium text-sm text-foreground">{term}</dt>
                        <dd className="text-sm text-muted-foreground">{description}</dd>
                    </div>
                ))}
            </dl>
            <form className="flex flex-col gap-6" onSubmit={submit}>
                <CredentialFields value={credentials} onChange={setCredentials} purpose="new-account" />
                <CustomButtonPrimary className="self-end" type="submit" loading={createUser.isPending}>
                    {t('create')}
                </CustomButtonPrimary>
            </form>
        </AuthLayout>
    )
}
