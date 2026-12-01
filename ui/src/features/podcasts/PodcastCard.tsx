import { Heart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { IconButton } from '@/components/IconButton'
import { cn } from '@/lib/utils'
import type { PodcastDto } from './api'
import { PodcastTagEditor } from './PodcastTagEditor'
import { useToggleFavorite } from './usePodcastMutations'

const MAX_VISIBLE_TAGS = 3

export const PodcastCard = ({ podcast }: { podcast: PodcastDto }) => {
    const { t } = useTranslation()
    const toggleFavorite = useToggleFavorite(podcast)
    const hiddenTags = podcast.tags.length - MAX_VISIBLE_TAGS

    return (
        <div className="group">
            <Link className="block" to={`${podcast.id}/episodes`}>
                <div className="relative mb-2">
                    <img
                        className={cn(
                            'rounded-xl transition-shadow group-hover:shadow-[0_4px_32px_rgba(0,0,0,var(--shadow-opacity))]',
                            !podcast.active && 'opacity-20',
                        )}
                        src={podcast.image_url}
                        alt=""
                    />
                    <IconButton
                        label={t(podcast.favorites ? 'remove-from-favorites' : 'add-to-favorites')}
                        className={cn(
                            'absolute top-2 right-2 cursor-pointer',
                            podcast.favorites
                                ? 'text-rose-700 hover:text-rose-600'
                                : 'ui-text-muted hover:ui-text-hover',
                        )}
                        onClick={(event) => {
                            // The button sits inside the link to the podcast.
                            event.preventDefault()
                            toggleFavorite.mutate(!podcast.favorites)
                        }}
                        aria-pressed={podcast.favorites}
                    >
                        <Heart size={20} fill="currentColor" aria-hidden="true" />
                    </IconButton>
                </div>
                <span className="block font-bold leading-[1.2] mb-2 ui-text transition-colors group-hover:ui-text-hover">
                    {podcast.name}
                </span>
                <span className="block leading-[1.2] text-sm ui-text-muted">{podcast.author}</span>
            </Link>

            <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                    {podcast.tags.slice(0, MAX_VISIBLE_TAGS).map((tag) => (
                        <span
                            key={tag.id}
                            className="inline-flex items-center rounded-md ui-input-surface px-2 py-0.5 text-xs ui-text"
                        >
                            {tag.name}
                        </span>
                    ))}
                    {hiddenTags > 0 && (
                        <span className="inline-flex items-center rounded-md ui-input-surface px-2 py-0.5 text-xs ui-text-muted">
                            +{hiddenTags}
                        </span>
                    )}
                </div>
                <PodcastTagEditor podcast={podcast} />
            </div>
        </div>
    )
}
