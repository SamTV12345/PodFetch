import type { ReactNode } from 'react'
import { ScrollView } from 'react-native'
import { SCREEN_PADDING } from '@/constants/theme'

/** A horizontally scrolling row that bleeds to the screen edges. */
export const Shelf = ({ children }: { children: ReactNode }) => (
    <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        overScrollMode="never"
        style={{ marginHorizontal: -SCREEN_PADDING }}
        contentContainerStyle={{ paddingHorizontal: SCREEN_PADDING, gap: 14 }}
    >
        {children}
    </ScrollView>
)

export const placeholders = (count: number, render: (key: number) => ReactNode) =>
    Array.from({ length: count }, (_, i) => render(i))
