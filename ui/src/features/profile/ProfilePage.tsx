import { useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomInput } from '@/components/CustomInput'
import { Loading } from '@/components/Loading'
import { PageHeader } from '@/components/PageHeader'
import { Panel } from '@/components/Panel'
import { useCurrentUser } from '@/features/auth/useCurrentUser'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import type { components } from '../../../schema'
import { ProfileCastDevices } from './cast/ProfileCastDevices'
import { SkipSettings } from './SkipSettings'
import { SyncGroupsSection } from './sync-groups/SyncGroupsSection'
import { TwoFactorSettings } from './TwoFactorSettings'

type User = components['schemas']['UserWithApiKey']
type ProfileUpdate = components['schemas']['UserCoreUpdateModel']

/** Username, password and API key; mounted once the account is loaded. */
const ProfileForm = ({ user }: { user: User }) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const updateProfile = $api.useMutation('put', '/api/v1/users/{username}')
    // The server makes the key; this page only shows it (#2471).
    const regenerateApiKey = $api.useMutation('post', '/api/v1/users/me/api-key')
    const [profile, setProfile] = useState<ProfileUpdate>({
        username: user.username,
        apiKey: user.apiKey,
        password: '',
    })
    const readOnly = user.readOnly

    const submit = (event: FormEvent) => {
        event.preventDefault()
        const { password, ...rest } = profile
        updateProfile.mutate(
            // An empty password keeps the current one.
            { body: password ? profile : rest, params: { path: { username: profile.username } } },
            // The account (and the menu showing its name) is cached per username; refetch it.
            { onSuccess: () => queryClient.invalidateQueries({ queryKey: getKey('/api/v1/users/{username}') }) },
        )
    }

    return (
        <form onSubmit={submit}>
            <div className="grid grid-cols-2 gap-5 mb-5">
                <label className="ml-2 mt-2 text-sm text-muted-foreground" htmlFor="username">
                    {t('username')}
                </label>
                <CustomInput
                    id="username"
                    autoComplete="username"
                    readOnly={readOnly}
                    value={profile.username}
                    onChange={(event) => setProfile({ ...profile, username: event.target.value })}
                />
                <label className="ml-2 mt-2 text-sm text-muted-foreground" htmlFor="password">
                    {t('password')}
                </label>
                <CustomInput
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="************"
                    readOnly={readOnly}
                    value={profile.password ?? ''}
                    onChange={(event) => setProfile({ ...profile, password: event.target.value })}
                />
                <label className="ml-2 mt-2 text-sm text-muted-foreground" htmlFor="apiKey">
                    {t('api-key')}
                </label>
                <div className="block relative">
                    <CustomInput disabled className="w-full" id="apiKey" readOnly value={profile.apiKey ?? ''} />
                    <button
                        disabled={readOnly || regenerateApiKey.isPending}
                        type="button"
                        aria-label={t('api-key-regenerate')}
                        title={t('api-key-regenerate')}
                        className="absolute right-2 top-1.5 text-foreground"
                        onClick={() =>
                            regenerateApiKey.mutate(undefined, {
                                onSuccess: (updated) => {
                                    setProfile((current) => ({ ...current, apiKey: updated.apiKey }))
                                    queryClient.invalidateQueries({ queryKey: getKey('/api/v1/users/{username}') })
                                },
                            })
                        }
                    >
                        <RefreshCw size={18} aria-hidden="true" />
                    </button>
                </div>
            </div>
            {/* A flex row instead of float-right keeps the button in flow. */}
            <div className="flex justify-end">
                <CustomButtonPrimary disabled={readOnly} type="submit" loading={updateProfile.isPending}>
                    {t('save')}
                </CustomButtonPrimary>
            </div>
        </form>
    )
}

export const UserManagementPage = () => {
    const { t } = useTranslation()
    const user = useCurrentUser().data

    return (
        <div className="flex max-w-3xl flex-col gap-6">
            <PageHeader title={t('profile')} className="mb-1" />
            <Panel>{user ? <ProfileForm user={user} /> : <Loading />}</Panel>
            <Panel title={t('totp-title')}>
                <TwoFactorSettings />
            </Panel>
            <Panel title={t('skip-title')} description={t('skip-description')}>
                <SkipSettings />
            </Panel>
            <Panel title={t('cast-devices')}>
                <ProfileCastDevices />
            </Panel>
            <Panel title={t('gpodder-sync-groups')}>
                <SyncGroupsSection />
            </Panel>
        </div>
    )
}
