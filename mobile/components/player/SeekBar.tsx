import Slider from '@react-native-community/slider'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { useTheme } from '@/hooks/useTheme'
import { formatTime } from '@/utils/progress'

type Props = {
    current: number
    duration: number
    onSeek: (seconds: number) => void
    /** Stretches the player skips (ads and the like), in percent of the episode. */
    skipped?: { uuid: string; left: number; width: number }[]
}

/** Position slider with elapsed and remaining time; follows the finger while dragging. */
export const SeekBar = ({ current, duration, onSeek, skipped = [] }: Props) => {
    const { colors } = useTheme()
    const [dragged, setDragged] = useState<number | null>(null)
    const shown = dragged ?? current

    return (
        <View>
            <Slider
                style={{ width: '100%', height: 36, marginHorizontal: -6 }}
                minimumValue={0}
                maximumValue={duration || 1}
                value={shown}
                onSlidingStart={() => setDragged(current)}
                onValueChange={(value) => setDragged((previous) => (previous === null ? null : value))}
                onSlidingComplete={(value) => {
                    onSeek(value)
                    setDragged(null)
                }}
                minimumTrackTintColor={colors.primary}
                maximumTrackTintColor={colors.input}
                thumbTintColor={colors.primary}
            />
            {skipped.length > 0 && (
                <View style={styles.marks} pointerEvents="none" accessibilityElementsHidden>
                    {skipped.map((range) => (
                        <View
                            key={range.uuid}
                            testID="skipped-segment"
                            style={[
                                styles.mark,
                                {
                                    left: `${range.left}%`,
                                    width: `${range.width}%`,
                                    backgroundColor: colors.mutedForeground,
                                },
                            ]}
                        />
                    ))}
                </View>
            )}
            <View style={styles.times}>
                <AppText variant="caption" style={styles.tabular}>
                    {formatTime(shown)}
                </AppText>
                <AppText variant="caption" style={styles.tabular}>
                    −{formatTime(duration - shown)}
                </AppText>
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    marks: { height: 3, marginTop: -6, marginBottom: 3 },
    mark: { position: 'absolute', top: 0, height: 3, borderRadius: 1.5, opacity: 0.45 },
    times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -2 },
    tabular: { fontVariant: ['tabular-nums'] },
})
