import type { paths } from '../../../schema'

type SearchResponse =
    paths['/api/v1/podcasts/{type_of}/{podcast}/search']['get']['responses'][200]['content']['application/json']

/** A podcast found in iTunes or PodIndex, in the shape both lists share. */
export type DirectoryPodcast = { id: number; title: string; artist: string; imageUrl: string }

/** iTunes answers with `results`, PodIndex with `feeds`. */
export const toDirectoryPodcasts = (response: SearchResponse | undefined): DirectoryPodcast[] | undefined => {
    if (response && 'resultCount' in response) {
        return response.results.map((podcast) => ({
            id: podcast.trackId ?? 0,
            title: podcast.collectionName ?? '',
            artist: podcast.artistName ?? '',
            imageUrl: podcast.artworkUrl600 ?? '',
        }))
    }
    if (response && 'feeds' in response) {
        return response.feeds.map((podcast) => ({
            id: podcast.id ?? 0,
            title: podcast.title ?? '',
            artist: podcast.author ?? '',
            imageUrl: podcast.artwork ?? '',
        }))
    }
    return undefined
}
