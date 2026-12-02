import type { Option } from '@/components/CustomSelect'
import type { components } from '../../../../schema'

export type Invite = components['schemas']['Invite']
export type InviteStatus = 'pending' | 'accepted' | 'expired'
export type InviteFilter = InviteStatus | 'all'

export const inviteStatus = (invite: Invite, now = Date.now()): InviteStatus => {
    if (invite.acceptedAt) {
        return 'accepted'
    }
    return Date.parse(invite.expiresAt) > now ? 'pending' : 'expired'
}

export const matchesFilter = (invite: Invite, filter: InviteFilter, now = Date.now()) =>
    filter === 'all' || inviteStatus(invite, now) === filter

export const INVITE_FILTERS: Option[] = (['all', 'accepted', 'pending', 'expired'] as const).map((value) => ({
    value,
    label: value,
    translationKey: `invite-status-${value}`,
}))
