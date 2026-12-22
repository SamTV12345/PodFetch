import type { ReactElement } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { PodcastEpisodeSlide } from '@/components/PodcastEpisodeSlide'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useTheme } from '@/hooks/useTheme'
import type { QueueItem } from '@/store/store'

type EpisodeListProps = { items: QueueItem[]; header: ReactElement; empty: ReactElement }

/** Episodes to play one after the other, under a header. Virtualized: there can be hundreds. */
export const EpisodeList = ({ items, header, empty }: EpisodeListProps) => {
    const { colors } = useTheme()
    const { isPlayerActive } = useAudioPlayerPadding()

    return (
        <FlatList
            data={items}
            // An episode can be in a playlist twice.
            keyExtractor={(item, index) => `${item.podcastEpisode.id}-${index}`}
            renderItem={({ index }) => (
                <View
                    style={[
                        styles.segment,
                        { backgroundColor: colors.card, borderColor: colors.border },
                        index === 0 && styles.first,
                        index === items.length - 1 && styles.last,
                    ]}
                >
                    {index > 0 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
                    <PodcastEpisodeSlide list={items} index={index} />
                </View>
            )}
            ListHeaderComponent={header}
            ListHeaderComponentStyle={{ marginBottom: 4 }}
            ListEmptyComponent={empty}
            overScrollMode="never"
            contentContainerStyle={[styles.content, { paddingBottom: isPlayerActive ? 110 : 32 }]}
        />
    )
}

const styles = StyleSheet.create({
    content: { paddingHorizontal: SCREEN_PADDING, paddingTop: 8 },
    // The rows together look like one ListCard.
    segment: { borderLeftWidth: 1, borderRightWidth: 1, overflow: 'hidden' },
    first: { borderTopWidth: 1, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
    last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
    divider: { height: StyleSheet.hairlineWidth },
})
