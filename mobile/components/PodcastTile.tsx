import { router } from 'expo-router'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { Cover } from '@/components/ui/Cover'
import { radius } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import type { Podcast } from '@/utils/library'

type PodcastTileProps = { podcast: Podcast; size: number; unplayed: number; showTitle: boolean }

/** A podcast in the library grid: its cover with the number of unplayed episodes; opens its page. */
const PodcastTileInner = ({ podcast, size, unplayed, showTitle }: PodcastTileProps) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    return (
        <Pressable
            accessibilityRole="link"
            accessibilityLabel={[podcast.name, unplayed > 0 && t('unplayed-count', { count: unplayed })]
                .filter(Boolean)
                .join(', ')}
            onPress={() => router.push({ pathname: '/podcasts/[id]/details', params: { id: podcast.id } })}
            style={({ pressed }) => [{ width: size, gap: 6 }, pressed && { opacity: 0.8 }]}
        >
            <View>
                <Cover
                    sources={[podcast.image_url]}
                    label={podcast.name}
                    style={{ width: size, height: size, borderRadius: radius.xl, backgroundColor: colors.muted }}
                />
                {unplayed > 0 && (
                    <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.background }]}>
                        <AppText
                            variant="captionStrong"
                            style={{ color: colors.primaryForeground, fontSize: 11, lineHeight: 15 }}
                        >
                            {unplayed > 999 ? '999+' : unplayed}
                        </AppText>
                    </View>
                )}
            </View>
            {showTitle && (
                <AppText variant="bodyStrong" style={{ fontSize: 12.5, lineHeight: 16 }} numberOfLines={2}>
                    {podcast.name}
                </AppText>
            )}
        </Pressable>
    )
}

const styles = StyleSheet.create({
    badge: {
        position: 'absolute',
        top: -5,
        right: -5,
        minWidth: 23,
        paddingHorizontal: 5,
        paddingVertical: 2,
        borderRadius: 12,
        borderWidth: 2,
        alignItems: 'center',
    },
})

export const PodcastTile = memo(PodcastTileInner)
