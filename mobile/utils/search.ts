import type { components } from '@/schema'

type Podcast = components['schemas']['PodcastDto']

/** Whether the name or the author contains the query. */
export const matchesPodcast = (podcast: Podcast, query: string) => {
    const needle = query.toLocaleLowerCase()
    return [podcast.name, podcast.author].some((text) => text?.toLocaleLowerCase().includes(needle))
}

/** A transcript hit in parts; the server marks the matches with `<b>`. */
export const snippetParts = (snippet: string) =>
    snippet
        .split(/<b>(.*?)<\/b>/)
        .map((text, index) => ({ text, match: index % 2 === 1 }))
        .filter((part) => part.text !== '')
