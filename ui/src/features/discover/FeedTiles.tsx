import type { FC } from 'react'
import { useAddPodcast } from '@/features/podcasts/useAddPodcast'
import type { components } from '../../../schema'
import { PodcastTile, TileGrid } from './PodcastTile'

type Feed = components['schemas']['Feed']

const ignore = () => {
    // reported by the HTTP middleware
}

/** Podcast Index feeds, subscribed by their feed URL. */
export const FeedTiles: FC<{ loading: boolean; feeds: Feed[]; emptyText?: string }> = ({
    loading,
    feeds,
    emptyText,
}) => {
    const { addByFeedUrl } = useAddPodcast()
    return (
        <TileGrid loading={loading} empty={feeds.length === 0} emptyText={emptyText}>
            {feeds.map((feed) => (
                <PodcastTile
                    key={feed.id ?? feed.url ?? feed.title}
                    title={feed.title ?? '—'}
                    author={feed.author}
                    image={feed.artwork ?? feed.image}
                    onAdd={feed.url ? () => addByFeedUrl(feed.url ?? '').catch(ignore) : undefined}
                />
            ))}
        </TileGrid>
    )
}
