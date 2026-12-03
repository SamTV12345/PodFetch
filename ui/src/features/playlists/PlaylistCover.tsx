import { ListMusic } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { components } from '../../../schema'

type PlaylistCoverProps = {
    items: components['schemas']['PodcastEpisodeWithHistory'][]
    className?: string
}

/** The covers of the first four episodes as a 2×2 mosaic; one cover below four, an icon while empty. */
export const PlaylistCover = ({ items, className }: PlaylistCoverProps) => {
    const covers = [...new Set(items.map((item) => item.podcastEpisode.local_image_url))].slice(0, 4)

    return (
        <span className={cn('grid aspect-square overflow-hidden rounded-xl bg-muted', className)}>
            {covers.length === 0 ? (
                <span className="grid place-items-center text-muted-foreground">
                    <ListMusic size={28} aria-hidden="true" />
                </span>
            ) : covers.length < 4 ? (
                <img src={covers[0]} alt="" className="h-full w-full object-cover" />
            ) : (
                <span className="grid grid-cols-2 grid-rows-2">
                    {covers.map((cover) => (
                        <img key={cover} src={cover} alt="" className="h-full w-full object-cover" />
                    ))}
                </span>
            )}
        </span>
    )
}
