import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomSelect } from '@/components/CustomSelect'
import { Switcher } from '@/components/Switcher'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { type Role, type User, useChangeRole } from './useUsers'

const ROLE_OPTIONS = ['admin', 'user', 'uploader'].map((role) => ({ value: role, translationKey: role }))

/** Mounted with the dialog, so each opening starts from the user's current role. */
const ChangeRoleForm = ({ user, onDone }: { user: User; onDone: () => void }) => {
    const { t } = useTranslation()
    const changeRole = useChangeRole()
    const [role, setRole] = useState(user.role)
    const [explicitConsent, setExplicitConsent] = useState(user.explicitConsent)

    const submit = (event: FormEvent) => {
        event.preventDefault()
        changeRole.mutate({ username: user.username, role: role as Role, explicitConsent }, { onSuccess: onDone })
    }

    return (
        <form onSubmit={submit}>
            <DialogTitle className="font-bold leading-tight! text-xl xs:text-2xl text-foreground mb-4">
                {t('change-role-user', { name: user.username })}
            </DialogTitle>
            <div className="mb-6">
                <label className="block mb-2 text-sm text-foreground" htmlFor="role">
                    {t('role')}
                </label>
                <CustomSelect
                    className="text-left w-full"
                    id="role"
                    options={ROLE_OPTIONS}
                    placeholder={t('select-role')}
                    value={role}
                    onChange={setRole}
                />
            </div>
            <div className="flex items-center gap-4 mb-6">
                <label className="text-sm text-foreground" htmlFor="allow-explicit-content">
                    {t('allow-explicit-content')}
                </label>
                <Switcher id="allow-explicit-content" checked={explicitConsent} onChange={setExplicitConsent} />
            </div>
            <CustomButtonPrimary className="float-right" type="submit" loading={changeRole.isPending}>
                {t('change-role')}
            </CustomButtonPrimary>
        </form>
    )
}

type ChangeRoleDialogProps = {
    /** The user whose role to change; the dialog is open while there is one. */
    user: User | undefined
    onClose: () => void
}

export const ChangeRoleDialog = ({ user, onClose }: ChangeRoleDialogProps) => (
    <Dialog open={user !== undefined} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-lg w-full">
            {user && <ChangeRoleForm key={user.username} user={user} onDone={onClose} />}
        </DialogContent>
    </Dialog>
)
