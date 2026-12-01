import { useQueryClient } from '@tanstack/react-query'
import copy from 'copy-text-to-clipboard'
import { Link as LinkIcon, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomSelect, type Option } from '@/components/CustomSelect'
import { ErrorIcon } from '@/components/icons/ErrorIcon'
import { Loading } from '@/components/Loading'
import { $api } from '@/lib/http'
import { formatTime } from '@/lib/time'
import { useSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'
import { CreateInviteModal } from './CreateInviteModal'

export type Invite = {
    id: string
    role: string
    createdAt: string
    acceptedAt: string
    expiresAt: string
}

enum InviteTypeSelection {
    all = 'all',
    pending = 'pending',
    accepted = 'accepted',
    expired = 'expired',
}

const INVITE_KEY_PREFIX = 'invite-status-'

const options: Option[] = [
    {
        label: 'All',
        value: InviteTypeSelection.all,
        translationKey: INVITE_KEY_PREFIX + InviteTypeSelection.all,
    },
    {
        value: InviteTypeSelection.accepted,
        label: 'Accepted',
        translationKey: INVITE_KEY_PREFIX + InviteTypeSelection.accepted,
    },
    {
        value: InviteTypeSelection.pending,
        label: 'Pending',
        translationKey: INVITE_KEY_PREFIX + InviteTypeSelection.pending,
    },
    {
        value: InviteTypeSelection.expired,
        label: 'Expired',
        translationKey: INVITE_KEY_PREFIX + InviteTypeSelection.expired,
    },
]

export const UserAdminInvites = () => {
    const { enqueueSnackbar } = useSnackbar()
    const queryClient = useQueryClient()
    const [selectedInviteType, setSelectedInviteType] = useState<InviteTypeSelection>(InviteTypeSelection.all)
    const { t } = useTranslation()
    const [inviteModalOpen, setInviteModalOpen] = useState(false)
    const invitesQueryOptions = $api.queryOptions('get', '/api/v1/invites', {}, { retry: false })
    const invitesQuery = $api.useQuery('get', '/api/v1/invites', {}, { retry: false })
    const invites = useMemo(() => invitesQuery.data ?? [], [invitesQuery.data])
    const setInvites = (update: (invites: components['schemas']['Invite'][]) => components['schemas']['Invite'][]) => {
        queryClient.setQueryData<components['schemas']['Invite'][]>(invitesQueryOptions.queryKey, (old) =>
            old ? update(old) : old,
        )
    }
    const inviteLinkMutation = $api.useMutation('get', '/api/v1/invites/{invite_id}/link')
    const deleteInviteMutation = $api.useMutation('delete', '/api/v1/invites/{invite_id}')

    const filteredInvites = useMemo(() => {
        switch (selectedInviteType) {
            case InviteTypeSelection.all:
                return invites
            case InviteTypeSelection.pending:
                return invites.filter((v) => v.acceptedAt == null && v.expiresAt > new Date().toISOString())
            case InviteTypeSelection.accepted:
                return invites.filter((v) => v.acceptedAt !== null)
            case InviteTypeSelection.expired:
                return invites.filter((v) => v.expiresAt < new Date().toISOString() && v.acceptedAt == null)
        }
    }, [invites, selectedInviteType])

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

    return (
        <div>
            <CreateInviteModal
                open={inviteModalOpen}
                onOpenChange={setInviteModalOpen}
                onCreated={(newInvite) => setInvites((current) => [...current, newInvite])}
            />

            <CustomSelect
                options={options}
                value={selectedInviteType}
                onChange={(v) => setSelectedInviteType(v as InviteTypeSelection)}
            />

            <CustomButtonPrimary
                className="flex items-center xs:float-right mb-4 xs:mb-10"
                onClick={() => {
                    setInviteModalOpen(true)
                }}
            >
                <Plus size={16} /> {t('add-new')}
            </CustomButtonPrimary>

            <div
                className={`
                scrollbox-x
                w-[calc(100vw-2rem)] ${/* viewport - padding */ ''}
                xs:w-[calc(100vw-4rem)] ${/* viewport - padding */ ''}
                md:w-[calc(100vw-18rem-4rem)] ${/* viewport - sidebar - padding */ ''}
            `}
            >
                <table className="text-left text-sm ui-text w-full">
                    <thead>
                        <tr className="border-b ui-border">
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
                            <th scope="col" className="pl-2 py-3"></th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredInvites.map((i) => (
                            <tr className="border-b ui-border" key={i.id}>
                                <td className="pr-2 py-4">
                                    <button
                                        type="button"
                                        className="text-left ui-text hover:ui-text-hover"
                                        onClick={() => {
                                            inviteLinkMutation
                                                .mutateAsync({
                                                    parseAs: 'text',
                                                    params: {
                                                        path: {
                                                            invite_id: i.id,
                                                        },
                                                    },
                                                })
                                                .then((v) => {
                                                    let inviteLink = ''
                                                    if (typeof v === 'string') {
                                                        inviteLink = v
                                                    } else if (v && typeof v === 'object') {
                                                        inviteLink = (v as { data?: string | null }).data ?? ''
                                                    }
                                                    if (!inviteLink) {
                                                        return
                                                    }
                                                    copy(inviteLink)
                                                    enqueueSnackbar(t('invite-link-copied'), {
                                                        autoHideDuration: 2000,
                                                        variant: 'success',
                                                    })
                                                })
                                        }}
                                        title={t('copy-link')}
                                    >
                                        {i.id}
                                        <LinkIcon size={16} className="inline-block align-middle ml-1" />
                                    </button>
                                </td>
                                <td className="px-2 py-4">{t(i.role)}</td>
                                <td className="px-2 py-4">{formatTime(i.createdAt)}</td>
                                <td className="px-2 py-4">{formatTime(i.expiresAt)}</td>
                                <td className="px-2 py-4">
                                    {i.acceptedAt ? formatTime(i.acceptedAt) : <span>-</span>}
                                </td>
                                <td className="pl-2 py-4">
                                    <button
                                        type="button"
                                        className="flex items-center float-right ui-text-danger hover:ui-text-danger-hover"
                                        onClick={() => {
                                            deleteInviteMutation
                                                .mutateAsync({
                                                    params: {
                                                        path: {
                                                            invite_id: i.id,
                                                        },
                                                    },
                                                })
                                                .then(() => {
                                                    enqueueSnackbar(t('invite-deleted'), { variant: 'success' })
                                                    setInvites((current) => current.filter((v) => v.id !== i.id))
                                                })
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
