import type { components } from '@/schema'
import { matchesPodcast } from '@/utils/search'

export type Podcast = components['schemas']['PodcastDto']
export type PodcastOverview = components['schemas']['PodcastOverview']

export const LIBRARY_SORTS = ['name', 'updated', 'unplayed'] as const
export type LibrarySort = (typeof LIBRARY_SORTS)[number]

export type LibraryPodcast = { podcast: Podcast; unplayed: number; newestEpisode?: string | null }

/** The podcasts that match the query, sorted, each with what the overview knows about it. */
export const libraryPodcasts = (
    podcasts: Podcast[],
    overview: PodcastOverview[],
    query: string,
    sort: LibrarySort,
): LibraryPodcast[] => {
    const known = new Map(overview.map((entry) => [entry.podcastId, entry]))
    const byName = (a: LibraryPodcast, b: LibraryPodcast) => a.podcast.name.localeCompare(b.podcast.name)
    const newest = (item: LibraryPodcast) => Date.parse(item.newestEpisode ?? '') || 0
    const compare: Record<LibrarySort, typeof byName> = {
        name: byName,
        updated: (a, b) => newest(b) - newest(a) || byName(a, b),
        unplayed: (a, b) => b.unplayed - a.unplayed || byName(a, b),
    }
    return podcasts
        .filter((podcast) => matchesPodcast(podcast, query.trim()))
        .map((podcast) => {
            const { unplayed = 0, newestEpisode } = known.get(podcast.id) ?? {}
            return { podcast, unplayed, newestEpisode }
        })
        .sort(compare[sort])
}

const MIN_COVER = 96

/** As many columns as covers fit next to each other, at least two; three on a usual phone. */
export const gridColumns = (width: number, gap: number) => Math.max(2, Math.floor((width + gap) / (MIN_COVER + gap)))
