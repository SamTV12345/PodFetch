import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { useStore } from '@/store/store'

/** The episode that plays after this one, with a button to go there now. */
export const UpNext = () => {
    const { t } = useTranslation()
    const next = useStore((state) => state.upNext[0])
    const playNext = useStore((state) => state.playNext)

    if (!next) return null
    return (
        <View style={styles.row}>
            <AppText variant="caption" style={{ flex: 1 }} numberOfLines={1}>
                {t('up-next', { name: next.podcastEpisode.name })}
            </AppText>
            <IconButton
                icon="play-skip-forward-outline"
                variant="ghost"
                size={36}
                accessibilityLabel={t('next-episode')}
                onPress={playNext}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
})
