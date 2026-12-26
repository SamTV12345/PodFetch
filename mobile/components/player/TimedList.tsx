import { type ReactNode, useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { useTheme } from '@/hooks/useTheme'
import { formatTime } from '@/utils/progress'

export type TimedRow = {
    key: string
    /** Where it starts; without it the row can't be played from. */
    seconds: number | null
    text: string
    speaker?: string | null
    /** Shown over the row, e.g. that an ad starts here. */
    header?: ReactNode
    /** Belongs to an ad. */
    isAd?: boolean
}

type TimedListProps = {
    rows: TimedRow[]
    /** The row that plays now, -1 for none. */
    active: number
    onSeek: (seconds: number) => void
    /** Tapping picks rows instead of playing from them; the list then holds still. */
    picking?: { picked: (key: string) => boolean; onPick: (key: string) => void }
}

/** How often to try for a row that is not laid out yet. */
const MAX_ATTEMPTS = 5

/** Rows with a time: tap one to play from there. Follows the playback until the reader scrolls. */
export const TimedList = ({ rows, active, onSeek, picking }: TimedListProps) => {
    const { colors } = useTheme()
    const list = useRef<FlatList<TimedRow>>(null)
    const [following, setFollowing] = useState(true)
    const attempts = useRef(0)
    const isPicking = picking !== undefined

    useEffect(() => {
        attempts.current = 0
        if (following && !isPicking && active >= 0) list.current?.scrollToIndex({ index: active, viewPosition: 0.3 })
    }, [following, isPicking, active])

    return (
        <FlatList
            ref={list}
            data={rows}
            keyExtractor={(row) => row.key}
            onScrollBeginDrag={() => setFollowing(false)}
            // The rows differ in height: go near the row first, then to it once it is there.
            onScrollToIndexFailed={({ index, averageItemLength }) => {
                list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })
                attempts.current += 1
                requestAnimationFrame(() => {
                    if (attempts.current <= MAX_ATTEMPTS && index < rows.length)
                        list.current?.scrollToIndex({ index, viewPosition: 0.3 })
                })
            }}
            contentContainerStyle={styles.content}
            style={{ flexShrink: 1 }}
            renderItem={({ item, index }) => {
                const isActive = index === active
                const isPicked = picking?.picked(item.key) ?? false
                const { seconds } = item
                const row = (
                    <Pressable
                        accessibilityRole={seconds === null ? 'text' : 'button'}
                        aria-selected={picking ? isPicked : isActive}
                        disabled={seconds === null}
                        onPress={() => {
                            if (seconds === null) return
                            if (picking) {
                                picking.onPick(item.key)
                                return
                            }
                            onSeek(seconds)
                            setFollowing(true)
                        }}
                        style={({ pressed }) => [
                            styles.row,
                            item.isAd && { borderLeftWidth: 2, borderLeftColor: colors.primary, borderRadius: 0 },
                            (isActive || isPicked) && { backgroundColor: colors.primarySoft },
                            pressed && { backgroundColor: colors.accent },
                        ]}
                    >
                        {seconds !== null && (
                            <AppText variant="caption" style={styles.time}>
                                {formatTime(seconds)}
                            </AppText>
                        )}
                        <AppText tone={isActive || isPicked ? 'default' : 'muted'} style={{ flex: 1 }}>
                            {item.speaker ? `${item.speaker}: ${item.text}` : item.text}
                        </AppText>
                    </Pressable>
                )
                return item.header ? (
                    <View>
                        {item.header}
                        {row}
                    </View>
                ) : (
                    row
                )
            }}
        />
    )
}

const styles = StyleSheet.create({
    content: { paddingHorizontal: 10, paddingVertical: 10 },
    row: { flexDirection: 'row', gap: 12, paddingHorizontal: 8, paddingVertical: 9, borderRadius: 8 },
    time: { width: 54, textAlign: 'right', fontVariant: ['tabular-nums'], lineHeight: 22 },
})
