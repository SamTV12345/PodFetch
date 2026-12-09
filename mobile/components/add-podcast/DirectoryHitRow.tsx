import { useTranslation } from 'react-i18next'
import { Image, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Feedback'
import { radius } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import type { DirectoryHit } from '@/utils/directory'

type Props = { hit: DirectoryHit; onAdd: () => void; disabled: boolean; loading: boolean }

/** One directory hit: cover, name, author, genre and an add button. */
export const DirectoryHitRow = ({ hit, onAdd, disabled, loading }: Props) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    return (
        <View style={styles.row}>
            <Image source={{ uri: hit.image }} style={[styles.cover, { backgroundColor: colors.muted }]} />
            <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="bodyStrong" style={{ fontSize: 14, lineHeight: 19 }} numberOfLines={2}>
                    {hit.title}
                </AppText>
                {hit.author ? (
                    <AppText variant="caption" numberOfLines={1}>
                        {hit.author}
                    </AppText>
                ) : null}
                {hit.genre ? (
                    <View style={{ marginTop: 4 }}>
                        <Badge label={hit.genre} />
                    </View>
                ) : null}
            </View>
            <IconButton
                icon="add"
                variant="primary"
                accessibilityLabel={t('add-podcast-button', { defaultValue: 'Podcast hinzufügen' })}
                onPress={onAdd}
                disabled={disabled}
                loading={loading}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
    cover: { width: 64, height: 64, borderRadius: radius.md },
})
