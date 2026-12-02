import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorIcon } from '@/components/icons/ErrorIcon'
import { Loading } from '@/components/Loading'
import { $api } from '@/lib/http'
import { formatTime } from '@/lib/time'
import { useSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'
import { ChangeRoleModal } from './ChangeRoleModal'

type User = components['schemas']['UserSummary']

export const UserAdminUsers = () => {
    const queryClient = useQueryClient()
    const { enqueueSnackbar } = useSnackbar()
    const { t } = useTranslation()
    const [changeRoleOpen, setChangeRoleOpen] = useState(false)
    const [userToEdit, setUserToEdit] = useState<components['schemas']['UserSummary'] | undefined>(undefined)
    const usersQueryOptions = $api.queryOptions('get', '/api/v1/users', {}, { retry: false })
    const usersQuery = $api.useQuery('get', '/api/v1/users', {}, { retry: false })
    const deleteUserMutation = $api.useMutation('delete', '/api/v1/users/{username}')
    const users = usersQuery.data ?? []

    const setUsers = (
        update: (users: components['schemas']['UserSummary'][]) => components['schemas']['UserSummary'][],
    ) => {
        queryClient.setQueryData<components['schemas']['UserSummary'][]>(usersQueryOptions.queryKey, (old) =>
            old ? update(old) : old,
        )
    }

    const deleteUser = (user: User) => {
        deleteUserMutation
            .mutateAsync({
                params: {
                    path: {
                        username: user.username,
                    },
                },
            })
            .then(() => {
                enqueueSnackbar(t('user-deleted'), { variant: 'success' })
                setUsers((current) => current.filter((u) => u.username !== user.username))
            })
    }

    if (usersQuery.isPending) {
        return <Loading />
    }

    if (usersQuery.isError) {
        return (
            <div className="w-full md:w-3/4 mx-auto">
                <ErrorIcon text={t('not-admin')} />
            </div>
        )
    }

    return (
        <div>
            <ChangeRoleModal
                open={changeRoleOpen}
                onOpenChange={setChangeRoleOpen}
                user={userToEdit}
                onSuccess={(updatedUser) => {
                    setUsers((current) =>
                        current.map((u) =>
                            u.username === updatedUser.username
                                ? { ...u, role: updatedUser.role, explicitConsent: updatedUser.explicitConsent }
                                : u,
                        ),
                    )
                }}
            />

            <div
                className={`
                scrollbox-x
                w-[calc(100vw-2rem)] ${/* viewport - padding */ ''}
                xs:w-[calc(100vw-4rem)] ${/* viewport - padding */ ''}
                md:w-[calc(100vw-18rem-4rem)] ${/* viewport - sidebar - padding */ ''}
            `}
            >
                <table className="text-left text-sm text-foreground w-full">
                    <thead>
                        <tr className="border-b border-border">
                            <th scope="col" className="pr-2 py-3">
                                {t('username')}
                            </th>
                            <th scope="col" className="px-2 py-3">
                                {t('role')}
                            </th>
                            <th scope="col" className="px-2 py-3">
                                {t('created')}
                            </th>
                            <th scope="col" className="pl-2 py-3"></th>
                        </tr>
                    </thead>
                    <tbody>
                        {users.map((v) => (
                            <tr className="border-b border-border" key={v.id}>
                                <td className="pr-2 py-4">{v.username}</td>
                                <td className="flex items-center px-2 py-4">
                                    {t(v.role)}

                                    <button
                                        type="button"
                                        className="flex ml-2"
                                        onClick={() => {
                                            setUserToEdit({
                                                role: v.role,
                                                id: v.id,
                                                createdAt: v.createdAt,
                                                explicitConsent: v.explicitConsent,
                                                username: v.username,
                                            })

                                            setChangeRoleOpen(true)
                                        }}
                                        title={t('change-role') || ''}
                                    >
                                        <Pencil size={18} className="text-foreground hover:text-muted-foreground" />
                                    </button>
                                </td>
                                <td className="px-2 py-4">{formatTime(v.createdAt)}</td>
                                <td className="pl-2 py-4">
                                    <button
                                        type="button"
                                        className="flex items-center float-right text-destructive hover:text-destructive/80"
                                        onClick={() => {
                                            deleteUser(v)
                                        }}
                                    >
                                        <Trash2 size={16} className="mr-1" />
                                        {t('delete')}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
