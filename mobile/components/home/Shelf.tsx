import type { ReactNode } from 'react'
import { FlatList, type ListRenderItem, ScrollView, useWindowDimensions, View } from 'react-native'
import { SCREEN_PADDING } from '@/constants/theme'

const GAP = 14
const edge = { marginHorizontal: -SCREEN_PADDING }
const inset = { paddingHorizontal: SCREEN_PADDING }
const Separator = () => <View style={{ width: GAP }} />

/** Only short skeleton rows use an eager ScrollView. */
export const Shelf = ({ children }: { children: ReactNode }) => (
    <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        overScrollMode="never"
        style={edge}
        contentContainerStyle={[inset, { gap: GAP }]}
    >
        {children}
    </ScrollView>
)

interface CardShelfProps<T> {
    items: readonly T[]
    cardWidth: number
    keyExtractor: (item: T) => string
    renderItem: ListRenderItem<T>
    /** Called when the end comes near, to load more. */
    onEndReached?: () => void
}

/** Lay out the visible row and one adjacent screen on either side.
 * Fixed widths keep fast swipes independent of the total number of shows.
 */
export function CardShelf<T>({ items, cardWidth, keyExtractor, renderItem, onEndReached }: CardShelfProps<T>) {
    const { width } = useWindowDimensions()
    const stride = cardWidth + GAP
    const visible = Math.max(1, Math.ceil(width / stride))
    return (
        <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            overScrollMode="never"
            style={edge}
            contentContainerStyle={inset}
            ItemSeparatorComponent={Separator}
            data={items}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            onEndReached={onEndReached}
            initialNumToRender={visible}
            maxToRenderPerBatch={visible}
            windowSize={3}
            getItemLayout={(_, index) => ({
                length: stride,
                offset: SCREEN_PADDING + stride * index,
                index,
            })}
        />
    )
}

export const placeholders = (count: number, render: (key: number) => ReactNode) =>
    Array.from({ length: count }, (_, i) => render(i))
