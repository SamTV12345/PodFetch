import { Ellipsis, Pencil, Play, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CustomDropdownMenu } from '@/components/CustomDropdownMenu'
import { IconButton } from '@/components/IconButton'
import { usePlayback } from '@/features/player/usePlayback'
import type { components } from '../../../schema'
import { PlaylistCover } from './PlaylistCover'
import { playlistSummary } from './playlistStats'
import { SmartBadge } from './SmartRulesEditor'

type PlaylistCardProps = {
    playlist: components['schemas']['PlaylistDto']
    onEdit: () => void
    onDelete: () => void
}

/** Cover mosaic that plays the playlist, its name that opens it, and a menu to edit or delete it. */
export const PlaylistCard = ({ playlist, onEdit, onDelete }: PlaylistCardProps) => {
    const { t } = useTranslation()
    const { playList } = usePlayback()
    const { items } = playlist

    return (
        <div className="group flex flex-col gap-2.5">
            <div className="relative">
                <Link to={playlist.id} tabIndex={-1} aria-hidden="true">
                    <PlaylistCover
                        items={items}
                        className="w-full transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                </Link>
                {items.length > 0 && (
                    <IconButton
                        label={t('play-playlist', { name: playlist.name })}
                        onClick={() => void playList(items, 0)}
                        className="absolute bottom-3 right-3 grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-lifted transition-all hover:bg-primary/90 active:scale-95 sm:translate-y-1 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:focus-visible:translate-y-0 sm:focus-visible:opacity-100"
                    >
                        <Play size={18} fill="currentColor" className="translate-x-px" aria-hidden="true" />
                    </IconButton>
                )}
            </div>
            <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                    <Link
                        to={playlist.id}
                        className="line-clamp-2 text-sm font-semibold leading-snug text-foreground hover:text-primary"
                    >
                        {playlist.name}
                    </Link>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                        {items.length > 0 ? playlistSummary(t, items) : t('playlist-empty-short')}
                    </span>
                    {playlist.rules && (
                        <span className="mt-1 block">
                            <SmartBadge rules={playlist.rules} />
                        </span>
                    )}
                </div>
                <CustomDropdownMenu
                    label={t('playlist-actions', { name: playlist.name })}
                    menuItems={[
                        { icon: <Pencil size={16} aria-hidden="true" />, translationKey: 'edit', onClick: onEdit },
                        { icon: <Trash2 size={16} aria-hidden="true" />, translationKey: 'delete', onClick: onDelete },
                    ]}
                    trigger={
                        <span className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                            <Ellipsis size={16} aria-hidden="true" />
                        </span>
                    }
                />
            </div>
        </div>
    )
}
