import { useMutation, useQueryClient } from '@tanstack/react-query'
import copy from 'copy-text-to-clipboard'
import { useTranslation } from 'react-i18next'
import { $api, client } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import type { Invite } from './inviteStatus'

const invitesKey = $api.queryOptions('get', '/api/v1/invites', {}).queryKey

export const useInvites = () => $api.useQuery('get', '/api/v1/invites', {}, { retry: false })

export const useInvitesCache = () => {
    const queryClient = useQueryClient()
    return (update: (invites: Invite[]) => Invite[]) =>
        queryClient.setQueryData<Invite[]>(invitesKey, (invites) => (invites ? update(invites) : invites))
}

export const useDeleteInvite = () => {
    const { t } = useTranslation()
    const updateInvites = useInvitesCache()

    return useMutation({
        mutationFn: (inviteId: string) =>
            client.DELETE('/api/v1/invites/{invite_id}', { params: { path: { invite_id: inviteId } } }),
        onSuccess: (_data, inviteId) => {
            updateInvites((invites) => invites.filter((invite) => invite.id !== inviteId))
            enqueueSnackbar(t('invite-deleted'), { variant: 'success' })
        },
    })
}

/** Copies the link someone accepts the invite with. */
export const useCopyInviteLink = () => {
    const { t } = useTranslation()

    return useMutation({
        mutationFn: async (inviteId: string) => {
            const { data } = await client.GET('/api/v1/invites/{invite_id}/link', {
                parseAs: 'text',
                params: { path: { invite_id: inviteId } },
            })
            if (!data) {
                throw new Error('The invite has no link')
            }
            return data
        },
        onSuccess: (link) => {
            copy(link)
            enqueueSnackbar(t('invite-link-copied'), { autoHideDuration: 2000, variant: 'success' })
        },
    })
}
