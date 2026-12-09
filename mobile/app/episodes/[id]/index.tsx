import { router, useLocalSearchParams } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Image, Linking, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { Badge, EmptyState, LoadingView, Notice, ProgressBar } from '@/components/ui/Feedback'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { formatBytes, useDownloadedEpisode, useEpisodeDownload } from '@/hooks/useDownloads'
import { useWatchProgress } from '@/hooks/useSync'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { isVideoUrl, resumeHistory, toPlayableEpisode } from '@/utils/episode'
import { formatTime } from '@/utils/progress'

export default function EpisodeDetailScreen() {
    const { t, i18n } = useTranslation()
    const { colors } = useTheme()
    const { id = '' } = useLocalSearchParams<{ id: string }>()
    const offlineMode = useStore((state) => state.offlineMode)
    const serverUrl = useStore((state) => state.serverUrl)
    const playEpisode = useStore((state) => state.playEpisode)
    const isCurrentEpisode = useStore((state) => state.podcastEpisodeRecord?.podcastEpisode.episode_id === id)
    const isPlaying = useStore((state) => state.isPlaying)
    const togglePlaying = useStore((state) => state.togglePlaying)

    // The server's watch state (position in seconds), unless offline.
    const serverHistory = $api.useQuery(
        'get',
        '/api/v1/podcasts/episode/{id}',
        { params: { path: { id } } },
        { enabled: Boolean(id) && Boolean(serverUrl) && !offlineMode },
    )
    const download = useDownloadedEpisode(id)
    const localProgress = useWatchProgress(id)
    const { isDownloaded } = useEpisodeDownload(id)

    const offlineEpisode = download.data ?? null
    // The furthest known position: offline listening may be ahead of the server, the web may be ahead of the device.
    const watchedMs = Math.max(localProgress.watchedTimeMs, (serverHistory.data?.position ?? 0) * 1000)
    const isLoading = download.isPending || (!offlineMode && serverHistory.isLoading && !offlineEpisode)

    const handlePlay = () => {
        if (isCurrentEpisode) {
            togglePlaying()
            return
        }
        if (!offlineEpisode) return
        playEpisode(
            toPlayableEpisode(offlineEpisode),
            undefined,
            resumeHistory(offlineEpisode, Math.floor(watchedMs / 1000), serverHistory.data),
        )
    }

    const displayTotalTime = offlineEpisode?.totalTime || serverHistory.data?.total || 0
    const progressPercent = displayTotalTime > 0 ? Math.min((watchedMs / 1000 / displayTotalTime) * 100, 100) : 0
    const displayName = offlineEpisode?.name || ''
    const displayImage = offlineEpisode?.imageUrl || offlineEpisode?.podcastImageUrl || ''
    const displayPodcastName = offlineEpisode?.podcastName || ''
    const displayFileSize = offlineEpisode?.fileSize
    const displayDownloadedAt = offlineEpisode?.downloadedAt
    const displayMediaPath = offlineEpisode?.localPath || ''
    const showVideoButton = Boolean(displayMediaPath) && isVideoUrl(displayMediaPath)

    if (isLoading) {
        return (
            <Screen>
                <ScreenHeader />
                <LoadingView />
            </Screen>
        )
    }

    if (!offlineEpisode) {
        return (
            <Screen>
                <ScreenHeader />
                <View style={styles.emptyContainer}>
                    <EmptyState
                        icon="alert-circle-outline"
                        title={offlineMode ? t('episode-not-available') : t('episode-not-found')}
                        message={
                            offlineMode
                                ? t('episode-not-available-offline-message')
                                : t('episode-download-first-message')
                        }
                        action={
                            <Button variant="secondary" block={false} label={t('back')} onPress={() => router.back()} />
                        }
                    />
                </View>
            </Screen>
        )
    }

    const isPlayingThis = isCurrentEpisode && isPlaying

    return (
        <Screen>
            <ScreenHeader
                trailing={offlineMode ? <Badge icon="cloud-offline-outline" label={t('offline')} /> : undefined}
            />
            <ScrollView overScrollMode="never" contentContainerStyle={styles.scrollContent}>
                <View style={styles.imageContainer}>
                    <Image
                        source={{ uri: displayImage }}
                        style={[styles.episodeImage, { backgroundColor: colors.muted }]}
                    />
                </View>

                <View style={{ gap: 6 }}>
                    {displayPodcastName ? (
                        <AppText variant="caption" align="center">
                            {displayPodcastName}
                        </AppText>
                    ) : null}
                    <AppText variant="display" align="center" style={{ fontSize: 24, lineHeight: 30 }}>
                        {displayName}
                    </AppText>
                </View>

                <View style={styles.metaContainer}>
                    <Badge icon="time-outline" label={formatTime(displayTotalTime)} />
                    {displayDownloadedAt && (
                        <Badge
                            icon="calendar-outline"
                            label={new Date(displayDownloadedAt).toLocaleDateString(i18n.language)}
                        />
                    )}
                    {isDownloaded && displayFileSize ? (
                        <Badge tone="success" icon="arrow-down-circle-outline" label={formatBytes(displayFileSize)} />
                    ) : null}
                </View>

                {progressPercent > 0 && (
                    <View style={{ gap: 6 }}>
                        <ProgressBar percent={progressPercent} />
                        <AppText variant="caption" align="center" style={{ fontVariant: ['tabular-nums'] }}>
                            {formatTime(watchedMs / 1000)} / {formatTime(displayTotalTime)}
                        </AppText>
                    </View>
                )}

                <View style={{ gap: 10 }}>
                    <Button
                        icon={isPlayingThis ? 'pause' : 'play'}
                        label={isPlayingThis ? t('pause') : progressPercent > 0 ? t('resume') : t('play')}
                        onPress={handlePlay}
                    />

                    {showVideoButton && (
                        <Button
                            variant="secondary"
                            icon="videocam-outline"
                            label={t('watch-video')}
                            onPress={() => Linking.openURL(displayMediaPath)}
                        />
                    )}
                </View>

                <Notice message={t('offline-sync-hint')} />
            </ScrollView>
        </Screen>
    )
}

const styles = StyleSheet.create({
    scrollContent: {
        paddingHorizontal: SCREEN_PADDING,
        paddingTop: 8,
        paddingBottom: 120, // Platz für den Player
        gap: 20,
    },
    emptyContainer: {
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: SCREEN_PADDING,
    },
    imageContainer: {
        alignItems: 'center',
    },
    episodeImage: {
        width: 220,
        height: 220,
        borderRadius: radius.xxl,
    },
    metaContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
    },
})
