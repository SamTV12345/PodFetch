import { useState } from 'react'
import { Image, type ImageStyle, type StyleProp } from 'react-native'
import { useStore } from '@/store/store'

type CoverProps = {
    /** The images to try, best first, e.g. the episode's and then the podcast's. */
    sources: ReadonlyArray<string | null | undefined>
    style?: StyleProp<ImageStyle>
}

/** The candidates to try, without blanks and repeats, ending with the server's default cover. */
export const coverCandidates = (sources: CoverProps['sources'], serverUrl: string | null | undefined) => {
    const fallback = serverUrl ? `${serverUrl.replace(/\/$/, '')}/ui/default.jpg` : undefined
    return [...new Set([...sources, fallback].filter((source): source is string => Boolean(source?.trim())))]
}

/**
 * Cover art that never stays broken: when one image fails to load (a
 * feed's image that is gone, a file that was deleted), the next takes its
 * place, down to the server's default cover; after that the style's
 * background shows.
 */
export const Cover = ({ sources, style }: CoverProps) => {
    const serverUrl = useStore((state) => state.serverUrl)
    const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
    const uri = coverCandidates(sources, serverUrl).find((candidate) => !failed.has(candidate))

    return (
        <Image
            testID="cover"
            source={uri ? { uri } : undefined}
            style={style}
            onError={() => {
                if (uri) setFailed((previous) => new Set(previous).add(uri))
            }}
        />
    )
}
