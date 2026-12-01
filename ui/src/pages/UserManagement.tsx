import { useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { type FC, useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { v4 } from 'uuid'
import type { components } from '../../schema'
import { getKey } from '../api/queryKeys'
import { CustomButtonPrimary } from '../components/CustomButtonPrimary'
import { CustomInput } from '../components/CustomInput'
import { Heading1 } from '../components/Heading1'
import { Heading2 } from '../components/Heading2'
import { ProfileCastDevices } from '../components/ProfileCastDevices'
import { ProfileGPodderSyncGroups } from '../components/ProfileGPodderSyncGroups'
import { $api } from '../utils/http'

type UserManagementPageProps = Record<string, never>

export const UserManagementPage: FC<UserManagementPageProps> = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const user = $api.useQuery('get', '/api/v1/users/{username}', {
        params: {
            path: {
                username: 'me',
            },
        },
    })
    const updateProfile = $api.useMutation('put', '/api/v1/users/{username}')
    const { control, handleSubmit, setValue } = useForm<components['schemas']['UserCoreUpdateModel']>({
        defaultValues: {
            username: '',
            apiKey: '',
        },
    })

    useEffect(() => {
        if (user.data?.username) {
            setValue('username', user.data.username)
            setValue('apiKey', user.data.apiKey)
        }
    }, [user.data, setValue])

    const update_settings = (data: components['schemas']['UserCoreUpdateModel']) => {
        if (data.password === '') {
            delete data.password
        }

        updateProfile
            .mutateAsync({
                body: data,
                params: {
                    path: {
                        username: data.username,
                    },
                },
            })
            .then(() => {
                // The account (and the menu showing its name) is cached per username; refetch it.
                return queryClient.invalidateQueries({ queryKey: getKey('/api/v1/users/{username}') })
            })
    }

    return (
        <div className="md:w-3/6">
            <Heading1>{t('profile')}</Heading1>
            <div className="mt-5">
                <form onSubmit={handleSubmit(update_settings)}>
                    <div className="grid grid-cols-2 gap-5 mb-5">
                        <label className="ml-2 mt-2 text-sm ui-text-muted" htmlFor="username">
                            {t('username')}
                        </label>
                        <Controller
                            name="username"
                            control={control}
                            render={({ field: { name, onChange, value } }) => (
                                <CustomInput
                                    id="username"
                                    loading={user.isLoading}
                                    readOnly={user.data?.readOnly}
                                    name={name}
                                    onChange={onChange}
                                    value={value}
                                />
                            )}
                        />
                        <label className="ml-2 mt-2 text-sm ui-text-muted" htmlFor="password">
                            {t('password')}
                        </label>
                        <Controller
                            name="password"
                            control={control}
                            render={({ field: { name, onChange, value } }) => (
                                <CustomInput
                                    id="password"
                                    placeholder="************"
                                    loading={user.isLoading}
                                    name={name}
                                    readOnly={user.data?.readOnly}
                                    onChange={onChange}
                                    value={value ?? ''}
                                />
                            )}
                        />
                        <label className="ml-2 mt-2 text-sm ui-text-muted" htmlFor="apiKey">
                            {t('api-key')}
                        </label>
                        <Controller
                            name="apiKey"
                            control={control}
                            render={({ field: { name, onChange, value } }) => (
                                <div className="block relative">
                                    <CustomInput
                                        disabled={true}
                                        loading={user.isLoading}
                                        className="w-full"
                                        id="apiKey"
                                        name={name}
                                        onChange={onChange}
                                        readOnly={user.data?.readOnly}
                                        value={value ?? ''}
                                    />
                                    <button
                                        disabled={user.data?.readOnly}
                                        hidden={user.isLoading}
                                        type="button"
                                        className="absolute right-2 top-1.5 ui-text"
                                        onClick={() => {
                                            setValue('apiKey', v4().replace(/-/g, ''))
                                        }}
                                    >
                                        <RefreshCw size={18} />
                                    </button>
                                </div>
                            )}
                        />
                    </div>
                    {/* `float-right` would take the button out of flow, so
                        the next section's border-t would slide underneath
                        it. Wrap in a flex row instead so the form has real
                        height. */}
                    <div className="flex justify-end">
                        <CustomButtonPrimary disabled={user.data?.readOnly || user.isLoading} type="submit">
                            {t('save')}
                        </CustomButtonPrimary>
                    </div>
                </form>
            </div>

            <div className="mt-12 pt-8 border-t ui-border">
                <Heading2>{t('cast-devices')}</Heading2>
                <div className="mt-5">
                    <ProfileCastDevices />
                </div>
            </div>

            <div className="mt-12 pt-8 border-t ui-border">
                <Heading2>{t('gpodder-sync-groups')}</Heading2>
                <div className="mt-5">
                    <ProfileGPodderSyncGroups />
                </div>
            </div>
        </div>
    )
}
