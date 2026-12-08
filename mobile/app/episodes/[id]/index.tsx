import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, Linking, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { Badge, EmptyState, LoadingView, Notice, ProgressBar } from '@/components/ui/Feedback'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { formatBytes, useEpisodeDownload } from '@/hooks/useDownloads'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { type DownloadedEpisode, offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { formatTime } from '@/utils/progress'

const inferExtension = (url: string): string => {
    const cleanPath = url.split('?')[0] || ''
    const ext = cleanPath.split('.').pop()?.toLowerCase() || ''
    return /^[a-z0-9]{2,8}$/.test(ext) ? ext : ''
}

const isVideoUrl = (url: string): boolean => {
    const extension = inferExtension(url)
    return ['mp4', 'm4v', 'mov', 'webm'].includes(extension)
}

export default function EpisodeDetailScreen() {
    const { t, i18n } = useTranslation()
    const { colors } = useTheme()
    const { id } = useLocalSearchParams<{ id: string }>()
    const offlineMode = useStore((state) => state.offlineMode)
    const serverUrl = useStore((state) => state.serverUrl)
    const playEpisode = useStore((state) => state.playEpisode)
    const currentEpisode = useStore((state) => state.podcastEpisodeRecord)
    const isPlaying = useStore((state) => state.isPlaying)
    const togglePlaying = useStore((state) => state.togglePlaying)

    const [offlineEpisode, setOfflineEpisode] = useState<DownloadedEpisode | null>(null)
    const [watchProgress, setWatchProgress] = useState<number>(0)
    const [isLoading, setIsLoading] = useState(true)

    // Online-Watchtime-Daten vom Server laden (nur wenn nicht im Offline-Modus)
    // Dieser Endpunkt gibt EpisodeDto zurück (action, position, total, etc.)
    const { data: onlineWatchData, isLoading: isOnlineLoading } = $api.useQuery(
        'get',
        '/api/v1/podcasts/episode/{id}',
        { params: { path: { id: id || '' } } },
        { enabled: !!id && !!serverUrl && !offlineMode },
    )

    // Download-Status prüfen
    const { isDownloaded } = useEpisodeDownload(id || '')

    // Lade Offline-Daten
    useEffect(() => {
        const loadOfflineData = async () => {
            if (!id) return
            setIsLoading(true)
            try {
                const downloaded = await offlineDB.getDownloadedEpisode(id)
                setOfflineEpisode(downloaded)

                const progress = await offlineDB.getWatchProgress(id)
                if (progress) {
                    // The server answer may have arrived first; keep the furthest position.
                    setWatchProgress((current) => Math.max(current, progress.watchedTime))
                }
            } catch (error) {
                console.error('Error loading offline data:', error)
            } finally {
                setIsLoading(false)
            }
        }
        loadOfflineData()
    }, [id])

    // Watchtime vom Server (falls vorhanden) in lokale Daten mergen
    useEffect(() => {
        if (onlineWatchData?.position) {
            // Server-Position in Millisekunden umrechnen (position ist in Sekunden)
            const serverProgress = onlineWatchData.position * 1000
            setWatchProgress((current) => Math.max(current, serverProgress))
        }
    }, [onlineWatchData])

    // Bestimme welche Daten angezeigt werden
    const isCurrentEpisode = currentEpisode?.podcastEpisode.episode_id === id

    // Im Offline-Modus brauchen wir die Offline-Episode, im Online-Modus reicht sie auch
    // (da wir von Downloads hierher navigieren)
    const hasData = !!offlineEpisode
    const combinedLoading = offlineMode ? isLoading : isLoading && isOnlineLoading

    const handlePlay = () => {
        if (isCurrentEpisode) {
            // Toggle play/pause für aktuelle Episode
            togglePlaying()
            return
        }

        if (!id || !offlineEpisode) return

        // Nutze Offline-Daten mit lokalem Pfad
        const offlineDto: components['schemas']['PodcastEpisodeDto'] = {
            episode_id: offlineEpisode.episodeId,
            podcast_id: offlineEpisode.podcastId,
            name: offlineEpisode.name,
            url: offlineEpisode.localPath,
            local_url: offlineEpisode.localPath,
            image_url: offlineEpisode.imageUrl || offlineEpisode.podcastImageUrl,
            local_image_url: offlineEpisode.imageUrl,
            total_time: offlineEpisode.totalTime,
            description: '',
            date_of_recording: offlineEpisode.downloadedAt,
            deleted: false,
            episode_numbering_processed: true,
            guid: offlineEpisode.episodeId,
            id: offlineEpisode.episodeId,
            status: true,
        }

        // Resume where the listener got furthest: offline listening may be ahead of the server.
        const historyItem: components['schemas']['EpisodeDto'] | undefined = onlineWatchData
            ? {
                  ...onlineWatchData,
                  position: Math.floor(watchProgress / 1000),
              }
            : watchProgress > 0
              ? {
                    podcast: '',
                    episode: offlineEpisode.localPath,
                    timestamp: new Date().toISOString(),
                    guid: offlineEpisode.episodeId,
                    action: 'play',
                    started: 0,
                    position: Math.floor(watchProgress / 1000),
                    total: offlineEpisode.totalTime,
                    device: 'mobile',
                }
              : undefined

        playEpisode(offlineDto, undefined, historyItem)
    }

    // Progress-Prozent berechnen
    const totalTime = offlineEpisode?.totalTime || onlineWatchData?.total || 0
    const progressPercent = totalTime > 0 ? Math.min((watchProgress / 1000 / totalTime) * 100, 100) : 0

    // Episoden-Daten für die Anzeige (primär aus Offline-Daten)
    const displayName = offlineEpisode?.name || ''
    const displayImage = offlineEpisode?.imageUrl || offlineEpisode?.podcastImageUrl || ''
    const displayPodcastName = offlineEpisode?.podcastName || ''
    const displayTotalTime = offlineEpisode?.totalTime || onlineWatchData?.total || 0
    const displayFileSize = offlineEpisode?.fileSize
    const displayDownloadedAt = offlineEpisode?.downloadedAt
    const displayMediaPath = offlineEpisode?.localPath || ''
    const showVideoButton = !!displayMediaPath && isVideoUrl(displayMediaPath)

    if (combinedLoading) {
        return (
            <Screen>
                <ScreenHeader />
                <LoadingView />
            </Screen>
        )
    }

    if (!hasData) {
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
                            {formatTime(watchProgress / 1000)} / {formatTime(displayTotalTime)}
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
