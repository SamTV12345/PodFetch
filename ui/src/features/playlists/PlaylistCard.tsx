import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import type { components } from '../../../schema'

type PlaylistCardProps = {
    playlist: components['schemas']['PlaylistDto']
    onEdit: () => void
    onDelete: () => void
}

export const PlaylistCard = ({ playlist, onEdit, onDelete }: PlaylistCardProps) => {
    const { t } = useTranslation()

    return (
        <div className="rounded-xl border border-border bg-background p-4 shadow-raised">
            <div className="mb-3">
                <h3 className="line-clamp-1 text-lg font-semibold text-foreground">{playlist.name}</h3>
                <div className="text-xs text-muted-foreground">{t('item_other', { count: playlist.items.length })}</div>
            </div>
            <div className="flex items-center gap-2">
                <Link
                    to={playlist.id}
                    className="bg-foreground hover:bg-foreground/85 rounded-lg px-3 py-2 text-sm leading-none text-background transition"
                >
                    {t('open')}
                </Link>
                <CustomButtonSecondary className="px-3 py-2" onClick={onEdit}>
                    {t('edit')}
                </CustomButtonSecondary>
                <button
                    type="button"
                    className="ml-auto flex items-center text-sm text-destructive hover:text-destructive/80"
                    onClick={onDelete}
                >
                    <Trash2 size={16} className="mr-1" aria-hidden="true" />
                    {t('delete')}
                </button>
            </div>
        </div>
    )
}
