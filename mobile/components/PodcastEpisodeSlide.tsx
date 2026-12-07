import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { DownloadButton, DownloadStatusIcon } from '@/components/DownloadButton'
import { AppText } from '@/components/ui/AppText'
import { ProgressBar } from '@/components/ui/Feedback'
import type { Theme } from '@/constants/theme'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { listenedFraction } from '@/utils/progress'

type PodcastEpisodeSlideProps = {
    episode: components['schemas']['PodcastEpisodeWithHistory']
    podcast?: components['schemas']['PodcastDto']
}

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 12,
        },
        current: { backgroundColor: colors.primarySoft },
        play: {
            width: 44,
            height: 44,
            borderRadius: 22,
            borderWidth: 1,
            alignItems: 'center',
            justifyContent: 'center',
        },
        text: { flex: 1, minWidth: 0, gap: 3 },
    })

/** One episode in a podcast's list, like the web's EpisodeRow: play, title and meta, download. */
export const PodcastEpisodeSlide = ({ episode, podcast }: PodcastEpisodeSlideProps) => {
    const { t, i18n } = useTranslation()
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const playEpisode = useStore((state) => state.playEpisode)
    const currentEpisode = useStore((state) => state.podcastEpisodeRecord)
    const isPlaying = useStore((state) => state.isPlaying)
    const audioPlayer = useStore((state) => state.audioPlayer)
    const setIsPlaying = useStore((state) => state.setIsPlaying)

    const isCurrentEpisode = currentEpisode?.podcastEpisode.episode_id === episode.podcastEpisode.episode_id
    const playingThis = isCurrentEpisode && isPlaying
    const history = episode.podcastHistoryItem
    const played = listenedFraction(history, episode.podcastEpisode.total_time)
    const finished = played >= 0.98
    const minutes = Math.round(episode.podcastEpisode.total_time / 60)

    const handlePlay = useCallback(() => {
        // Wenn diese Episode bereits geladen ist, nur Play/Pause toggeln
        if (isCurrentEpisode && audioPlayer) {
            if (isPlaying) {
                audioPlayer.pause()
                setIsPlaying(false)
            } else {
                audioPlayer.play()
                setIsPlaying(true)
            }
        } else {
            // Neue Episode starten - mit History für die gespeicherte Position
            playEpisode(episode.podcastEpisode, podcast, episode.podcastHistoryItem)
        }
    }, [episode, podcast, playEpisode, isCurrentEpisode, audioPlayer, isPlaying, setIsPlaying])

    const meta = [
        new Date(episode.podcastEpisode.date_of_recording).toLocaleDateString(i18n.language),
        minutes > 0 ? t('minutes-short', { minutes }) : undefined,
        history && played > 0 && !finished
            ? t('minutes-remaining-short', { minutes: Math.max(1, Math.round((1 - played) * minutes)) })
            : undefined,
        finished ? t('played') : undefined,
    ]
        .filter(Boolean)
        .join(' · ')

    return (
        <View style={[styles.row, isCurrentEpisode && styles.current]}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(playingThis ? 'pause' : 'play')}
                onPress={handlePlay}
                style={({ pressed }) => [
                    styles.play,
                    playingThis
                        ? { backgroundColor: colors.primary, borderColor: colors.primary }
                        : { backgroundColor: colors.card, borderColor: colors.input },
                    pressed && { transform: [{ scale: 0.95 }] },
                ]}
            >
                <Ionicons
                    name={playingThis ? 'pause' : 'play'}
                    size={16}
                    color={
                        playingThis ? colors.primaryForeground : finished ? colors.mutedForeground : colors.foreground
                    }
                    style={!playingThis && { marginLeft: 2 }}
                />
            </Pressable>

            <Pressable
                style={styles.text}
                accessibilityRole="link"
                onPress={() => {
                    router.push({
                        pathname: '/episodes/[id]',
                        params: { id: episode.podcastEpisode.id },
                    })
                }}
            >
                <AppText
                    variant="bodyStrong"
                    style={{
                        fontSize: 14,
                        lineHeight: 19,
                        color: finished ? colors.mutedForeground : colors.foreground,
                    }}
                    numberOfLines={2}
                >
                    {episode.podcastEpisode.name}
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <AppText variant="caption" style={{ fontSize: 12, flexShrink: 1 }} numberOfLines={1}>
                        {meta}
                    </AppText>
                    <DownloadStatusIcon episodeId={episode.podcastEpisode.episode_id} size={12} />
                </View>
                {history && played > 0 && !finished && (
                    <ProgressBar percent={played * 100} style={{ width: 140, maxWidth: '100%', marginTop: 3 }} />
                )}
            </Pressable>

            {podcast && (
                <DownloadButton episode={episode.podcastEpisode} podcast={podcast} size={20} showProgress={true} />
            )}
        </View>
    )
}
