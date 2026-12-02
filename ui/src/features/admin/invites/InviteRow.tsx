import { Link as LinkIcon, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatTime } from '@/lib/time'
import type { Invite } from './inviteStatus'

type InviteRowProps = {
    invite: Invite
    onCopyLink: () => void
    onDelete: () => void
}

export const InviteRow = ({ invite, onCopyLink, onDelete }: InviteRowProps) => {
    const { t } = useTranslation()

    return (
        <tr className="border-b border-border">
            <td className="pr-2 py-4">
                <button
                    type="button"
                    className="text-left text-foreground hover:text-muted-foreground"
                    onClick={onCopyLink}
                    title={t('copy-link')}
                >
                    {invite.id}
                    <LinkIcon size={16} className="inline-block align-middle ml-1" aria-hidden="true" />
                </button>
            </td>
            <td className="px-2 py-4">{t(invite.role)}</td>
            <td className="px-2 py-4">{formatTime(invite.createdAt)}</td>
            <td className="px-2 py-4">{formatTime(invite.expiresAt)}</td>
            <td className="px-2 py-4">{invite.acceptedAt ? formatTime(invite.acceptedAt) : '-'}</td>
            <td className="pl-2 py-4">
                <button
                    type="button"
                    className="flex items-center float-right text-destructive hover:text-destructive/80"
                    onClick={onDelete}
                >
                    <Trash2 size={16} className="mr-1" aria-hidden="true" />
                    {t('delete')}
                </button>
            </td>
        </tr>
    )
}
