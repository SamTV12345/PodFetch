import { type ImgHTMLAttributes, useState } from 'react'

/** Shown when no other image loads. */
export const DEFAULT_ARTWORK = `${import.meta.env.BASE_URL}default.jpg`

type ArtworkProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError'> & {
    /** The images to try, best first, e.g. the episode's and then the podcast's. */
    sources: ReadonlyArray<string | null | undefined>
}

/** The candidates to try, without blanks and repeats, ending with the default. */
export const artworkCandidates = (sources: ArtworkProps['sources']) => [
    ...new Set([...sources.filter((source): source is string => Boolean(source?.trim())), DEFAULT_ARTWORK]),
]

/**
 * Cover art that never shows as a broken image: when one source fails to
 * load (a feed's image that is gone, a file that was deleted), the next
 * one takes its place, down to the default cover.
 */
export const Artwork = ({ sources, alt = '', ...props }: ArtworkProps) => {
    const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
    const candidates = artworkCandidates(sources)
    const src = candidates.find((candidate) => !failed.has(candidate)) ?? DEFAULT_ARTWORK

    return (
        // biome-ignore lint/a11y/noNoninteractiveElementInteractions: onError reacts to loading, not to the user
        <img
            {...props}
            alt={alt}
            src={src}
            onError={() => {
                if (src !== DEFAULT_ARTWORK) setFailed((previous) => new Set(previous).add(src))
            }}
        />
    )
}
