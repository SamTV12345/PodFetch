import type { components } from '@/schema'

type ItunesResult = components['schemas']['ItunesModel']
type PodindexResult = components['schemas']['Feed']

export type DirectorySource = 'itunes' | 'podindex'

/** A podcast found in a directory, the same shape for iTunes and Podindex. */
export type DirectoryHit = { id: number; title: string; author?: string; genre?: string; image: string }

/** The server's search answer (iTunes `results` or Podindex `feeds`) as hits; entries without an id can't be added. */
export const toDirectoryHits = (source: DirectorySource, data: unknown): DirectoryHit[] => {
    if (!data || typeof data !== 'object') return []
    if (source === 'itunes' && 'results' in data) {
        return (data.results as ItunesResult[]).flatMap((item) =>
            item.collectionId
                ? [
                      {
                          id: item.collectionId,
                          title: item.collectionName || item.trackName || '',
                          author: item.artistName ?? undefined,
                          genre: item.primaryGenreName ?? undefined,
                          image: item.artworkUrl100 || item.artworkUrl60 || '',
                      },
                  ]
                : [],
        )
    }
    if (source === 'podindex' && 'feeds' in data) {
        return (data.feeds as PodindexResult[]).flatMap((item) =>
            item.id
                ? [
                      {
                          id: item.id,
                          title: item.title || '',
                          author: item.author || item.ownerName || undefined,
                          image: item.artwork || item.image || '',
                      },
                  ]
                : [],
        )
    }
    return []
}
