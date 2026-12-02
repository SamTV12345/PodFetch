import type { FC, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'

type PodcastTileProps = {
    title: string
    author?: string | null
    image?: string | null
    /** Extra line under the author, e.g. the genre. */
    note?: ReactNode
    onAdd?: () => void
}

/** A suggested podcast with its cover and an Add button. */
export const PodcastTile: FC<PodcastTileProps> = ({ title, author, image, note, onAdd }) => {
    const { t } = useTranslation()
    return (
        <li className="bg-background rounded-xl p-4 flex gap-4">
            {image ? (
                <img src={image} alt="" loading="lazy" className="w-20 h-20 rounded-lg object-cover flex-shrink-0" />
            ) : (
                <div className="w-20 h-20 rounded-lg bg-accent flex-shrink-0" />
            )}
            <div className="flex flex-col min-w-0 flex-1">
                <span className="font-medium truncate">{title}</span>
                <span className="text-sm text-muted-foreground truncate">{author ?? ''}</span>
                <div className="flex items-center justify-between gap-2 mt-auto">
                    <span className="text-xs text-muted-foreground truncate">{note}</span>
                    <CustomButtonPrimary className="self-start px-3 py-1.5" disabled={!onAdd} onClick={onAdd}>
                        {t('add')}
                    </CustomButtonPrimary>
                </div>
            </div>
        </li>
    )
}

/** Loading, empty or the grid of tiles. */
export const TileGrid: FC<{ loading: boolean; empty: boolean; emptyText?: string; children: ReactNode }> = ({
    loading,
    empty,
    emptyText,
    children,
}) => {
    const { t } = useTranslation()
    if (loading) return <p className="text-muted-foreground">…</p>
    if (empty) return <p className="text-muted-foreground">{emptyText ?? t('discover-no-results')}</p>
    return <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{children}</ul>
}
