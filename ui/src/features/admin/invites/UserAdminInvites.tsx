import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomSelect } from '@/components/CustomSelect'
import { ErrorIcon } from '@/components/icons/ErrorIcon'
import { Loading } from '@/components/Loading'
import { CreateInviteModal } from './CreateInviteModal'
import { InviteRow } from './InviteRow'
import { INVITE_FILTERS, type InviteFilter, matchesFilter } from './inviteStatus'
import { useCopyInviteLink, useDeleteInvite, useInvites, useInvitesCache } from './useInvites'

export const UserAdminInvites = () => {
    const { t } = useTranslation()
    const [filter, setFilter] = useState<InviteFilter>('all')
    const [createOpen, setCreateOpen] = useState(false)
    const invitesQuery = useInvites()
    const updateInvites = useInvitesCache()
    const copyLink = useCopyInviteLink()
    const deleteInvite = useDeleteInvite()

    if (invitesQuery.isPending) {
        return <Loading />
    }
    if (invitesQuery.isError) {
        return (
            <div className="w-full md:w-3/4 mx-auto">
                <ErrorIcon text={t('not-admin')} />
            </div>
        )
    }

    const now = Date.now()
    const invites = invitesQuery.data.filter((invite) => matchesFilter(invite, filter, now))

    return (
        <div>
            <CreateInviteModal
                open={createOpen}
                onOpenChange={setCreateOpen}
                onCreated={(invite) => updateInvites((current) => [...current, invite])}
            />

            <CustomSelect
                aria-label={t('invite-status-all')}
                options={INVITE_FILTERS}
                value={filter}
                onChange={(value) => setFilter(value as InviteFilter)}
            />

            <CustomButtonPrimary
                className="flex items-center xs:float-right mb-4 xs:mb-10"
                onClick={() => setCreateOpen(true)}
            >
                <Plus size={16} aria-hidden="true" /> {t('add-new')}
            </CustomButtonPrimary>

            {/* The table scrolls inside the viewport minus padding (and the sidebar from md on). */}
            <div className="scrollbox-x w-[calc(100vw-2rem)] xs:w-[calc(100vw-4rem)] md:w-[calc(100vw-18rem-4rem)]">
                <table className="text-left text-sm text-foreground w-full">
                    <thead>
                        <tr className="border-b border-border">
                            <th scope="col" className="pr-2 py-3">
                                ID
                            </th>
                            <th scope="col" className="px-2 py-3">
                                {t('role')}
                            </th>
                            <th scope="col" className="px-2 py-3">
                                {t('created')}
                            </th>
                            <th scope="col" className="px-2 py-3">
                                {t('expires-at')}
                            </th>
                            <th scope="col" className="px-2 py-3">
                                {t('accepted-at')}
                            </th>
                            <th scope="col" className="pl-2 py-3">
                                <span className="sr-only">{t('delete')}</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {invites.map((invite) => (
                            <InviteRow
                                key={invite.id}
                                invite={invite}
                                onCopyLink={() => copyLink.mutate(invite.id)}
                                onDelete={() => deleteInvite.mutate(invite.id)}
                            />
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
