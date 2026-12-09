import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { useTheme } from '@/hooks/useTheme'

type Props = { label: string; seconds: number; direction: 'back' | 'forward'; onPress: () => void }

/** A ±seconds button around the play button, like the web's PlayerTimeControls. */
export const SkipButton = ({ label, seconds, direction, onPress }: Props) => {
    const { colors } = useTheme()
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onPress}
            hitSlop={8}
            style={({ pressed }) => [styles.skip, pressed && { transform: [{ scale: 0.94 }] }]}
        >
            <Ionicons
                name={direction === 'back' ? 'play-back-outline' : 'play-forward-outline'}
                size={24}
                color={colors.foreground}
            />
            <AppText variant="captionStrong" tone="muted">
                {direction === 'back' ? '−' : '+'}
                {seconds}
            </AppText>
        </Pressable>
    )
}

const styles = StyleSheet.create({
    skip: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', gap: 1 },
})
