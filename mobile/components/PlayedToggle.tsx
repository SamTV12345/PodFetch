import { Ionicons } from '@expo/vector-icons'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, type StyleProp, StyleSheet } from 'react-native'
import { useMarkPlayed } from '@/hooks/useMarkPlayed'
import { useTheme } from '@/hooks/useTheme'

type PlayedToggleProps = {
    episodeId: string
    played: boolean
    style?: StyleProp<object>
}

/** A tick over an episode cover that marks it played (or back to unplayed). */
export const PlayedToggle: FC<PlayedToggleProps> = ({ episodeId, played, style }) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const mark = useMarkPlayed()
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(played ? 'mark-unplayed' : 'mark-played')}
            onPress={() => mark.mutate({ params: { path: { id: episodeId } }, body: { played: !played } })}
            style={({ pressed }) => [
                styles.wrap,
                { backgroundColor: played ? colors.primary : colors.card },
                style,
                pressed && { opacity: 0.8 },
            ]}
        >
            <Ionicons
                name={played ? 'checkmark-done' : 'checkmark'}
                size={12}
                color={played ? colors.card : colors.foreground}
            />
        </Pressable>
    )
}

const styles = StyleSheet.create({
    wrap: { borderRadius: 6, padding: 3 },
})
