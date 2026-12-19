import { router } from 'expo-router'
import { memo, type FC } from 'react'
import { Image, Pressable, StyleSheet } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { radius, type Theme } from '@/constants/theme'
import { useThemedStyles } from '@/hooks/useTheme'
import type { components } from '@/schema'

export const PODCAST_CARD_WIDTH = 128

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        card: { width: PODCAST_CARD_WIDTH, gap: 8 },
        cover: {
            width: PODCAST_CARD_WIDTH,
            height: PODCAST_CARD_WIDTH,
            borderRadius: radius.xl,
            backgroundColor: colors.muted,
        },
    })

/** Cover and name of a subscribed podcast; opens its page. */
const PodcastCardInner: FC<{ podcast: components['schemas']['PodcastDto'] }> = ({ podcast }) => {
    const styles = useThemedStyles(makeStyles)
    return (
        <Pressable
            accessibilityRole="link"
            accessibilityLabel={podcast.name}
            onPress={() => router.push({ pathname: '/podcasts/[id]/details', params: { id: podcast.id } })}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
        >
            <Image style={styles.cover} source={{ uri: podcast.image_url }} />
            <AppText variant="bodyStrong" style={{ fontSize: 13, lineHeight: 17 }} numberOfLines={2}>
                {podcast.name}
            </AppText>
        </Pressable>
    )
}

export const PodcastCard = memo(PodcastCardInner)
