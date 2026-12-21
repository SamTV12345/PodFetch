import { type FC, memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { DownloadStatusIcon } from '@/components/DownloadButton'
import { PlayedToggle } from '@/components/PlayedToggle'
import { AppText } from '@/components/ui/AppText'
import { Cover } from '@/components/ui/Cover'
import { ProgressBar } from '@/components/ui/Feedback'
import { radius, type Theme } from '@/constants/theme'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { listenedFraction, minutesLeft } from '@/utils/progress'

export const CONTINUE_CARD_WIDTH = 288

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        card: {
            width: CONTINUE_CARD_WIDTH,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 12,
            borderRadius: radius.xl,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
        },
        cover: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.muted },
        text: { flex: 1, minWidth: 0, gap: 4 },
        progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
    })

/** An episode the listener started: picks up where they left off (the web's ContinueCard). */
const PodcastEpisodeCardInner: FC<{
    podcastEpisode: components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']
}> = ({ podcastEpisode }) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const total = podcastEpisode.podcastEpisode.total_time
    const percent = listenedFraction(podcastEpisode.episode, total) * 100
    const minutes = minutesLeft(podcastEpisode.episode, total)

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={podcastEpisode.podcastEpisode.name}
            onPress={() => useStore.getState().setPodcastEpisodeRecord(podcastEpisode)}
            style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.accent }]}
        >
            <Cover
                style={styles.cover}
                sources={[podcastEpisode.podcastEpisode.local_image_url, podcastEpisode.podcast?.image_url]}
                label={podcastEpisode.podcast?.name}
            />
            <View style={styles.text}>
                <AppText variant="bodyStrong" style={{ fontSize: 14, lineHeight: 18 }} numberOfLines={2}>
                    {podcastEpisode.podcastEpisode.name}
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <AppText variant="caption" style={{ fontSize: 12, flexShrink: 1 }} numberOfLines={1}>
                        {podcastEpisode.podcast?.name}
                    </AppText>
                    <DownloadStatusIcon episodeId={podcastEpisode.podcastEpisode.episode_id} size={12} />
                    <PlayedToggle episodeId={podcastEpisode.podcastEpisode.episode_id} played={percent >= 98} />
                </View>
                <View style={styles.progressRow}>
                    <ProgressBar percent={percent} style={{ flex: 1 }} />
                    <AppText variant="caption" style={{ fontSize: 11, lineHeight: 14 }}>
                        {t('minutes-remaining-short', { minutes })}
                    </AppText>
                </View>
            </View>
        </Pressable>
    )
}

export const PodcastEpisodeCard = memo(PodcastEpisodeCardInner)
