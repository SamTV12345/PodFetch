import { Pencil, ShieldOff, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { HorizontalScroll } from '@/components/HorizontalScroll'
import { ErrorIcon } from '@/components/icons/ErrorIcon'
import { Loading } from '@/components/Loading'
import { formatTime } from '@/lib/time'
import { ChangeRoleDialog } from './ChangeRoleDialog'
import { type User, useDeleteUser, useResetTwoFactor, useUsers } from './useUsers'

export const UserAdminUsers = () => {
    const { t } = useTranslation()
    const usersQuery = useUsers()
    const deleteUser = useDeleteUser()
    const [userToEdit, setUserToEdit] = useState<User>()
    const resetTwoFactor = useResetTwoFactor()
    const [userToReset, setUserToReset] = useState<User>()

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
            <ChangeRoleDialog user={userToEdit} onClose={() => setUserToEdit(undefined)} />
            <ConfirmModal
                open={userToReset !== undefined}
                onOpenChange={(open) => !open && setUserToReset(undefined)}
                headerText={t('totp-reset-title', { name: userToReset?.username ?? '' })}
                bodyText={t('totp-reset-body')}
                acceptText={t('totp-turn-off')}
                rejectText={t('cancel')}
                onAccept={() => {
                    if (userToReset) resetTwoFactor.mutate(userToReset.username)
                    setUserToReset(undefined)
                }}
            />
            <HorizontalScroll className="rounded-xl border border-border bg-card px-4">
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
                            <th scope="col" className="pl-2 py-3">
                                <span className="sr-only">{t('delete')}</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {usersQuery.data.map((user) => (
                            <tr className="border-b border-border" key={user.id}>
                                <td className="pr-2 py-4">{user.username}</td>
                                <td className="flex items-center px-2 py-4">
                                    {t(user.role)}
                                    <button
                                        type="button"
                                        className="flex ml-2 text-foreground hover:text-muted-foreground"
                                        onClick={() => setUserToEdit(user)}
                                        aria-label={t('change-role-user', { name: user.username })}
                                        title={t('change-role')}
                                    >
                                        <Pencil size={18} aria-hidden="true" />
                                    </button>
                                </td>
                                <td className="px-2 py-4">{formatTime(user.createdAt)}</td>
                                <td className="pl-2 py-4">
                                    <button
                                        type="button"
                                        className="flex items-center float-right ml-4 text-destructive hover:text-destructive/80"
                                        onClick={() => deleteUser.mutate(user.username)}
                                    >
                                        <Trash2 size={16} className="mr-1" aria-hidden="true" />
                                        {t('delete')}
                                    </button>
                                    <button
                                        type="button"
                                        className="flex items-center float-right text-foreground hover:text-muted-foreground"
                                        onClick={() => setUserToReset(user)}
                                        aria-label={t('totp-reset-title', { name: user.username })}
                                        title={t('totp-reset-title', { name: user.username })}
                                    >
                                        <ShieldOff size={16} aria-hidden="true" />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </HorizontalScroll>
        </div>
    )
}
