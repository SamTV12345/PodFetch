import { type FC, memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { DownloadStatusIcon } from '@/components/DownloadButton'
import { PlayedToggle } from '@/components/PlayedToggle'
import { AppText } from '@/components/ui/AppText'
import { Cover } from '@/components/ui/Cover'
import { radius, type Theme } from '@/constants/theme'
import { useThemedStyles } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { listenedFraction } from '@/utils/progress'

export const EPISODE_CARD_WIDTH = 144

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        card: { width: EPISODE_CARD_WIDTH, gap: 8 },
        coverWrap: {
            width: EPISODE_CARD_WIDTH,
            height: EPISODE_CARD_WIDTH,
            borderRadius: radius.xl,
            overflow: 'hidden',
            backgroundColor: colors.muted,
        },
        cover: { width: '100%', height: '100%' },
        track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: colors.border },
        fill: { height: 4, backgroundColor: colors.primary },
        played: { position: 'absolute', top: 8, left: 8 },
        download: {
            position: 'absolute',
            top: 8,
            right: 8,
            borderRadius: radius.sm,
            padding: 3,
            backgroundColor: colors.card,
        },
    })

type TimelineEpisodeCardProps = {
    episode: components['schemas']['TimeLinePodcastEpisode']
}

/** Cover, title and podcast of a new episode; plays it on tap (the web's EpisodeCard). */
const TimelineEpisodeCardInner: FC<TimelineEpisodeCardProps> = ({ episode }) => {
    const { t } = useTranslation()
    const styles = useThemedStyles(makeStyles)
    const total = episode.podcast_episode.total_time ?? 0
    const percent = listenedFraction(episode.history, total) * 100
    const minutes = Math.round(total / 60)

    const handlePress = () => {
        const record: components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode'] = {
            podcastEpisode: episode.podcast_episode,
            podcast: episode.podcast,
            episode: episode.history || {
                podcast: episode.podcast?.rssfeed || '',
                episode: episode.podcast_episode.url,
                timestamp: new Date().toISOString(),
                guid: episode.podcast_episode.guid,
                action: 'play',
                started: 0,
                position: 0,
                total: episode.podcast_episode.total_time,
                device: 'mobile',
            },
        }
        useStore.getState().setPodcastEpisodeRecord(record)
    }

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={episode.podcast_episode.name}
            onPress={handlePress}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
        >
            <View style={styles.coverWrap}>
                <Cover
                    style={styles.cover}
                    sources={[episode.podcast_episode.local_image_url, episode.podcast?.image_url]}
                    label={episode.podcast?.name}
                />
                {percent > 0 && (
                    <View style={styles.track}>
                        <View style={[styles.fill, { width: `${percent}%` }]} />
                    </View>
                )}
                <DownloadBadge episodeId={episode.podcast_episode.episode_id} style={styles.download} />
                <PlayedToggle
                    episodeId={episode.podcast_episode.episode_id}
                    played={percent >= 98}
                    style={styles.played}
                />
            </View>
            <AppText variant="bodyStrong" style={{ fontSize: 13, lineHeight: 17 }} numberOfLines={2}>
                {episode.podcast_episode.name}
            </AppText>
            <AppText variant="caption" style={{ fontSize: 12, lineHeight: 16, marginTop: -4 }} numberOfLines={1}>
                {minutes > 0
                    ? `${episode.podcast?.name ?? ''} · ${t('minutes-short', { minutes })}`
                    : episode.podcast?.name}
            </AppText>
        </Pressable>
    )
}

/** The downloaded check on a cover, on a small card chip so it reads on any artwork. */
const DownloadBadge = ({ episodeId, style }: { episodeId: string; style: object }) => (
    <DownloadStatusIcon episodeId={episodeId} size={12} wrapperStyle={style} />
)

export const TimelineEpisodeCard = memo(TimelineEpisodeCardInner)
