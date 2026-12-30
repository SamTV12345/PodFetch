import { Ionicons } from '@expo/vector-icons'
import { createContext, type ReactElement, useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    Animated,
    FlatList,
    type FlatListProps,
    type GestureResponderEvent,
    StyleSheet,
    View,
    type ViewInstance,
    type ViewProps,
} from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { dropIndex, makesWay, moved } from '@/utils/reorder'

/** This close to the top or bottom of the list, a held row scrolls it. */
const SCROLL_ZONE = 90
const SCROLL_STEP = 9
const FRAME_MS = 16

type Drag = { from: number; to: number }

type Reorder = {
    drag: Drag | null
    offset: Animated.Value
    rowHeight: number
    count: number
    start: (index: number, pageY: number) => void
    follow: (pageY: number) => void
    drop: () => void
    cancel: () => void
    move: (from: number, to: number) => void
}

const ReorderContext = createContext<Reorder | null>(null)

const useReorder = () => {
    const reorder = useContext(ReorderContext)
    if (!reorder) throw new Error('Only inside a ReorderableList')
    return reorder
}

/** The list's cell: the held row follows the finger above the others, which make way for it. */
const Cell = ({ index, style, children, onLayout }: ViewProps & { index: number }) => {
    const { drag, offset, rowHeight } = useReorder()
    const held = drag?.from === index
    const translateY = held ? offset : drag ? makesWay(index, drag.from, drag.to) * rowHeight : 0
    // The same component either way: another one would mount the row anew, and
    // the grip would lose the finger that has just touched it.
    return (
        <Animated.View onLayout={onLayout} style={[style, held && styles.held, { transform: [{ translateY }] }]}>
            {children}
        </Animated.View>
    )
}

/** The grip of a row: hold and move it. Screen readers get "move up" and "move down" instead. */
export const DragHandle = ({ index, label }: { index: number; label: string }) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { count, start, follow, drop, cancel, move } = useReorder()
    return (
        <View
            accessible
            accessibilityLabel={`${t('change-order')}: ${label}`}
            accessibilityActions={[
                ...(index > 0 ? [{ name: 'up', label: t('move-up') }] : []),
                ...(index < count - 1 ? [{ name: 'down', label: t('move-down') }] : []),
            ]}
            onAccessibilityAction={(event) =>
                move(index, event.nativeEvent.actionName === 'up' ? index - 1 : index + 1)
            }
            onStartShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(event) => {
                start(index, event.nativeEvent.pageY)
                // Keeps the list itself from scrolling under the finger.
                return true
            }}
            onResponderMove={(event: GestureResponderEvent) => follow(event.nativeEvent.pageY)}
            onResponderRelease={drop}
            onResponderTerminate={cancel}
            style={styles.handle}
        >
            <Ionicons name="reorder-three-outline" size={22} color={colors.subtleForeground} />
        </View>
    )
}

type ReorderableListProps<T> = Omit<FlatListProps<T>, 'data' | 'renderItem' | 'CellRendererComponent'> & {
    data: T[]
    /** Every row has this height, so a place in the list is a matter of arithmetic. */
    rowHeight: number
    /** Covered at the bottom, e.g. by the tab bar: scrolling starts above it. */
    bottomInset: number
    renderItem: (info: { item: T; index: number }) => ReactElement
    onReorder: (items: T[]) => void
}

/** A list the user puts in order: every row holds a `DragHandle`. */
export const ReorderableList = <T,>({ data, rowHeight, bottomInset, onReorder, ...rest }: ReorderableListProps<T>) => {
    const frame = useRef<ViewInstance>(null)
    const list = useRef<FlatList<T>>(null)
    const viewport = useRef({ top: 0, bottom: Number.POSITIVE_INFINITY })
    const scroll = useRef({ y: 0, max: 0, height: 0 })
    const grabbed = useRef({ pageY: 0, scrollY: 0, latestY: 0 })
    const [offset] = useState(() => new Animated.Value(0))
    const [drag, setDrag] = useState<Drag | null>(null)
    /** Whether the held row is at the top (-1) or bottom (1) edge. */
    const [edge, setEdge] = useState(0)

    /** Moves the held row to the finger, or to where the list has scrolled under it. */
    const place = () => {
        if (!drag) return
        const { pageY, scrollY, latestY } = grabbed.current
        const distance = latestY - pageY + scroll.current.y - scrollY
        offset.setValue(distance)
        const to = dropIndex(drag.from, distance, rowHeight, data.length)
        if (to !== drag.to) setDrag({ from: drag.from, to })
    }

    const end = () => {
        setDrag(null)
        setEdge(0)
    }

    const move = (from: number, to: number) => {
        if (from !== to && to in data) onReorder(moved(data, from, to))
    }

    const scrollOn = useEffectEvent(() => {
        const { y, max } = scroll.current
        const next = Math.max(0, Math.min(max, y + edge * SCROLL_STEP))
        if (next === y) return
        scroll.current.y = next
        list.current?.scrollToOffset({ offset: next, animated: false })
        place()
    })

    useEffect(() => {
        if (edge === 0) return
        const timer = setInterval(scrollOn, FRAME_MS)
        return () => clearInterval(timer)
    }, [edge])

    const reorder: Reorder = {
        drag,
        offset,
        rowHeight,
        count: data.length,
        move,
        start: (index, pageY) => {
            grabbed.current = { pageY, scrollY: scroll.current.y, latestY: pageY }
            offset.setValue(0)
            setDrag({ from: index, to: index })
        },
        follow: (pageY) => {
            grabbed.current.latestY = pageY
            const { top, bottom } = viewport.current
            setEdge(pageY < top + SCROLL_ZONE ? -1 : pageY > bottom - bottomInset - SCROLL_ZONE ? 1 : 0)
            place()
        },
        drop: () => {
            if (drag) move(drag.from, drag.to)
            end()
        },
        cancel: end,
    }

    return (
        <ReorderContext.Provider value={reorder}>
            <View
                ref={frame}
                style={styles.fill}
                onLayout={() =>
                    frame.current?.measureInWindow((_x, y, _width, height) => {
                        viewport.current = { top: y, bottom: y + height }
                    })
                }
            >
                <FlatList
                    {...rest}
                    ref={list}
                    data={data}
                    // Rows look different while one is held.
                    extraData={drag}
                    CellRendererComponent={Cell}
                    // The held row must not vanish when it leaves the place it came from.
                    removeClippedSubviews={false}
                    scrollEnabled={!drag}
                    scrollEventThrottle={16}
                    onScroll={(event) => {
                        // While a row is held only this component scrolls, and knows better than a late event.
                        if (!drag) scroll.current.y = event.nativeEvent.contentOffset.y
                    }}
                    onLayout={(event) => {
                        scroll.current.height = event.nativeEvent.layout.height
                    }}
                    onContentSizeChange={(_width, height) => {
                        scroll.current.max = Math.max(0, height - scroll.current.height)
                    }}
                />
            </View>
        </ReorderContext.Provider>
    )
}

const styles = StyleSheet.create({
    fill: { flex: 1 },
    held: { zIndex: 1, elevation: 8, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
    handle: { width: 34, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
})
