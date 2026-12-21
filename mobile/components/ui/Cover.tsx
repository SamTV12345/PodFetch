import { memo, useState } from 'react'
import { Image, type ImageStyle, type StyleProp, StyleSheet, Text, View } from 'react-native'
import { useStore } from '@/store/store'

type CoverProps = {
    /** The images to try, best first, e.g. the episode's and then the podcast's. */
    sources: ReadonlyArray<string | null | undefined>
    style?: StyleProp<ImageStyle>
    /** Shown as a tile with the first letter when no image candidate loads. */
    label?: string
}

/** The candidates to try, without blanks and repeats, ending with the server's default cover. */
export const coverCandidates = (sources: CoverProps['sources'], serverUrl: string | null | undefined) => {
    const fallback = serverUrl ? `${serverUrl.replace(/\/$/, '')}/ui/default.jpg` : undefined
    return [...new Set([...sources, fallback].filter((source): source is string => Boolean(source?.trim())))]
}

/** How often a failed image is tried again before the next candidate takes over (a dropped connection is not a gone file). */
export const COVER_RETRIES = 2

/**
 * Cover art that never stays broken: an image that fails to load is tried
 * again twice, then (a feed's image that is gone, a file that was deleted)
 * the next one takes its place, down to the server's default cover; after
 * that a tile with the first letter of the label shows.
 */
const CoverInner = ({ sources, style, label }: CoverProps) => {
    const serverUrl = useStore((state) => state.serverUrl)
    const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
    const [retries, setRetries] = useState<Readonly<Record<string, number>>>({})
    const uri = coverCandidates(sources, serverUrl).find((candidate) => !failed.has(candidate))

    if (!uri) {
        return (
            <View style={[style, styles.fallback]}>
                <Text style={styles.fallbackText}>{label?.trim().charAt(0).toUpperCase() || '?'}</Text>
            </View>
        )
    }
    return (
        <Image
            // A new key makes the Image load again.
            key={`${uri}#${retries[uri] ?? 0}`}
            testID="cover"
            source={{ uri }}
            style={style}
            onError={() => {
                const tried = retries[uri] ?? 0
                if (tried < COVER_RETRIES) setRetries((previous) => ({ ...previous, [uri]: tried + 1 }))
                else setFailed((previous) => new Set(previous).add(uri))
            }}
        />
    )
}

const styles = StyleSheet.create({
    fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
    fallbackText: { fontSize: 20, fontWeight: '600', opacity: 0.5 },
})

export const Cover = memo(CoverInner)
