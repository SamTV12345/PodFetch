import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { $api, client } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import type { components, paths } from '../../../../schema'

export type User = components['schemas']['UserSummary']
export type Role = paths['/api/v1/users/{username}/role']['put']['requestBody']['content']['application/json']['role']

const usersKey = $api.queryOptions('get', '/api/v1/users', {}).queryKey

export const useUsers = () => $api.useQuery('get', '/api/v1/users', {}, { retry: false })

const useUsersCache = () => {
    const queryClient = useQueryClient()
    return (update: (users: User[]) => User[]) =>
        queryClient.setQueryData<User[]>(usersKey, (users) => (users ? update(users) : users))
}

export const useDeleteUser = () => {
    const { t } = useTranslation()
    const updateUsers = useUsersCache()

    return useMutation({
        mutationFn: (username: string) => client.DELETE('/api/v1/users/{username}', { params: { path: { username } } }),
        onSuccess: (_data, username) => {
            updateUsers((users) => users.filter((user) => user.username !== username))
            enqueueSnackbar(t('user-deleted'), { variant: 'success' })
        },
    })
}

/** Turns a user's two-factor login off, for a lost phone. */
export const useResetTwoFactor = () => {
    const { t } = useTranslation()
    return useMutation({
        mutationFn: (username: string) =>
            client.DELETE('/api/v1/users/{username}/two-factor', { params: { path: { username } } }),
        onSuccess: (_data, username) =>
            enqueueSnackbar(t('totp-reset-done', { name: username }), { variant: 'success' }),
    })
}

export const useChangeRole = () => {
    const { t } = useTranslation()
    const updateUsers = useUsersCache()

    return useMutation({
        mutationFn: async ({
            username,
            role,
            explicitConsent,
        }: Pick<User, 'username' | 'explicitConsent'> & { role: Role }) => {
            await client.PUT('/api/v1/users/{username}/role', {
                params: { path: { username } },
                body: { role, explicitConsent },
            })
        },
        onSuccess: (_data, { username, role, explicitConsent }) => {
            updateUsers((users) =>
                users.map((user) => (user.username === username ? { ...user, role, explicitConsent } : user)),
            )
            enqueueSnackbar(t('role-changed'), { variant: 'success' })
        },
    })
}
