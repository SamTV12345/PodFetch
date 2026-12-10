import Slider from '@react-native-community/slider'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { useTheme } from '@/hooks/useTheme'
import { formatTime } from '@/utils/progress'

type Props = { current: number; duration: number; onSeek: (seconds: number) => void }

/** Position slider with elapsed and remaining time; follows the finger while dragging. */
export const SeekBar = ({ current, duration, onSeek }: Props) => {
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
    times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -2 },
    tabular: { fontVariant: ['tabular-nums'] },
})
