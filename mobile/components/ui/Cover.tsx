import { memo } from 'react'
import { StyleSheet } from 'react-native'
import { useState } from 'react'
import { Image, Text, type ImageStyle, type StyleProp, View } from 'react-native'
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

/**
 * Cover art that never stays broken: when one image fails to load (a
 * feed's image that is gone, a file that was deleted), the next takes its
 * place, down to the server's default cover; after that the style's
 * background shows.
 */
const CoverInner = ({ sources, style, label }: CoverProps) => {
    const serverUrl = useStore((state) => state.serverUrl)
    const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
    const uri = coverCandidates(sources, serverUrl).find((candidate) => !failed.has(candidate))

    if (!uri) {
        return (
            <View style={[style, styles.fallback]}>
                <Text style={styles.fallbackText}>{label?.trim().charAt(0).toUpperCase() ?? '?'}</Text>
            </View>
        )
    }
    return (
        <Image
            testID="cover"
            source={{ uri }}
            style={style}
            onError={() => {
                if (uri) setFailed((previous) => new Set(previous).add(uri))
            }}
        />
    )
}

const styles = StyleSheet.create({
    fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
    fallbackText: { fontSize: 20, fontWeight: '600', opacity: 0.5 },
})

export const Cover = memo(CoverInner)
