import MaskedView from '@react-native-masked-view/masked-view'
import { LinearGradient } from 'expo-linear-gradient'
import React, { type ReactElement } from 'react'
import { StyleSheet, View } from 'react-native'
import Reanimated, {
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withTiming,
} from 'react-native-reanimated'

interface SkeletonProps {
    /**
     * background of the loader componenet hexcode
     */
    background: string

    /**
     * highlight color of the loader component hexcode
     */
    highlight: string

    /**
     * the children components inside SkeletonLoading
     */
    children: ReactElement
}

const SkeletonLoading: React.FC<SkeletonProps> = ({ children, background, highlight }) => {
    const [layout, setLayout] = React.useState<{
        width: number
        height: number
    }>()
    const shared = useSharedValue(0)

    const animStyle = useAnimatedStyle(() => {
        const x = interpolate(shared.get(), [0, 1], [layout ? -layout.width : 0, layout ? layout.width : 0])
        return {
            transform: [{ translateX: x }],
        }
    })

    // set() instead of assigning .value: the React Compiler treats hook results as immutable.
    React.useEffect(() => {
        shared.set(withRepeat(withTiming(1, { duration: 1000 }), Infinity))
    }, [shared])

    if (!layout) {
        return <View onLayout={(event) => setLayout(event.nativeEvent.layout)}>{children}</View>
    }

    return (
        <MaskedView maskElement={children} style={{ width: layout.width, height: layout.height }}>
            <View style={[styles.container, { backgroundColor: background }]} />

            <Reanimated.View style={[StyleSheet.absoluteFill, animStyle]}>
                <MaskedView
                    style={StyleSheet.absoluteFill}
                    maskElement={
                        <LinearGradient
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={StyleSheet.absoluteFill}
                            colors={['transparent', 'black', 'transparent']}
                        />
                    }
                >
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: highlight }]} />
                </MaskedView>
            </Reanimated.View>
        </MaskedView>
    )
}

export default SkeletonLoading

const styles = StyleSheet.create({
    container: {
        flexGrow: 1,
        overflow: 'hidden',
    },
})
