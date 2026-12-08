import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { $api, isAuthError, validatePodFetchServer } from '@/client'
import { PODCAST_CARD_WIDTH, PodcastCard } from '@/components/PodcastCard'
import { CONTINUE_CARD_WIDTH, PodcastEpisodeCard } from '@/components/PodcastEpisodeCard'
import { TimelineEpisodeCard } from '@/components/TimelineEpisodeCard'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { ListCard } from '@/components/ui/Card'
import { EmptyState, Notice } from '@/components/ui/Feedback'
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton'
import { Screen, SectionHeader } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useTheme } from '@/hooks/useTheme'
import { type DownloadedEpisode, offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { isInProgress } from '@/utils/progress'

const NEW_EPISODES = 10

/** Morning until noon, afternoon until six, evening after that (like the web). */
const greetingKey = (hour: number) =>
    hour < 5
        ? 'greeting-evening'
        : hour < 12
          ? 'greeting-morning'
          : hour < 18
            ? 'greeting-afternoon'
            : 'greeting-evening'

/** A horizontally scrolling row that bleeds to the screen edges. */
const Shelf = ({ children }: { children: ReactNode }) => (
    <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        overScrollMode="never"
        style={{ marginHorizontal: -SCREEN_PADDING }}
        contentContainerStyle={{ paddingHorizontal: SCREEN_PADDING, gap: 14 }}
    >
        {children}
    </ScrollView>
)

const placeholders = (count: number, render: (key: number) => ReactNode) =>
    Array.from({ length: count }, (_, i) => render(i))

const HomeScreen = () => {
    const serverUrl = useStore((state) => state.serverUrl)
    const offlineMode = useStore((state) => state.offlineMode)
    const authType = useStore((state) => state.authType)
    const clearServerUrl = useStore((state) => state.clearServerUrl)
    const clearAuth = useStore((state) => state.clearAuth)
    const username = useStore((state) => state.userProfile?.username ?? state.basicAuthUsername)
    const router = useRouter()
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { contentPaddingBottom } = useAudioPlayerPadding()

    const [connectionError, setConnectionError] = useState<'auth-required' | 'connection-failed' | null>(null)

    const [offlineEpisodes, setOfflineEpisodes] = useState<DownloadedEpisode[]>([])
    const [isLoadingOffline, setIsLoadingOffline] = useState(false)

    useEffect(() => {
        if (offlineMode) {
            setIsLoadingOffline(true)
            offlineDB
                .getAllDownloadedEpisodes()
                .then((episodes) => setOfflineEpisodes(episodes))
                .catch(console.error)
                .finally(() => setIsLoadingOffline(false))
        }
    }, [offlineMode])

    useEffect(() => {
        const checkServerAuth = async () => {
            if (!serverUrl || offlineMode) return

            try {
                const result = await validatePodFetchServer(serverUrl)
                if (result.success) {
                    const config = result.config
                    // Server requires auth but we have none configured
                    if ((config.basicAuth || config.oidcConfigured) && authType === 'none') {
                        setConnectionError('auth-required')
                    } else {
                        setConnectionError(null)
                    }
                } else {
                    setConnectionError('connection-failed')
                }
            } catch {
                setConnectionError('connection-failed')
            }
        }

        checkServerAuth()
    }, [serverUrl, offlineMode, authType])

    const {
        data,
        isLoading,
        isError,
        error,
        refetch: refetchPodcasts,
    } = $api.useQuery(
        'get',
        '/api/v1/podcasts',
        {},
        {
            enabled: !!serverUrl && !offlineMode && !connectionError,
        },
    )
    const lastWatchedData = $api.useQuery(
        'get',
        '/api/v1/podcasts/episode/lastwatched',
        {},
        {
            enabled: !!serverUrl && !offlineMode && !connectionError,
        },
    )

    const timelineData = $api.useQuery(
        'get',
        '/api/v1/podcasts/timeline',
        {
            params: {
                query: {
                    favoredOnly: false,
                    notListened: false,
                    favoredEpisodes: false,
                },
            },
        },
        {
            enabled: !!serverUrl && !offlineMode && !connectionError,
        },
    )

    const [isRefreshing, setIsRefreshing] = useState(false)

    const onRefresh = useCallback(async () => {
        if (offlineMode) return

        setIsRefreshing(true)
        try {
            await Promise.all([refetchPodcasts(), lastWatchedData.refetch(), timelineData.refetch()])
        } catch (e) {
            console.error('Refresh error:', e)
        } finally {
            setIsRefreshing(false)
        }
    }, [offlineMode, refetchPodcasts, lastWatchedData, timelineData])

    // Check for API errors (e.g., 401 Unauthorized)
    useEffect(() => {
        if (isError && error) {
            // The query error is the response body (often empty), so String(error) never
            // showed 401/403; the client throws an AuthError for those.
            const errorMessage = String(error)
            if (isAuthError(error)) {
                setConnectionError('auth-required')
            } else if (errorMessage.includes('Network') || errorMessage.includes('fetch')) {
                setConnectionError('connection-failed')
            }
        }
    }, [isError, error])

    const handleReconnect = () => {
        // Clear auth and redirect to server setup
        clearAuth()
        clearServerUrl()
        router.replace('/server-setup')
    }

    const greeting = username
        ? t(greetingKey(new Date().getHours()), { name: username })
        : t(`${greetingKey(new Date().getHours())}-plain`)

    // Offline-Modus Ansicht
    if (offlineMode) {
        return (
            <Screen>
                <ScrollView contentContainerStyle={[styles.content, { paddingBottom: contentPaddingBottom }]}>
                    <AppText variant="display" accessibilityRole="header">
                        {t('offline-downloads', { defaultValue: 'Deine Downloads' })}
                    </AppText>

                    <Notice
                        tone="warning"
                        icon="cloud-offline-outline"
                        message={t('offline-mode-active', { defaultValue: 'Offline-Modus aktiv' })}
                        onPress={() => router.push('/(tabs)/settings')}
                    />

                    {isLoadingOffline ? (
                        <View style={{ gap: 10 }}>
                            {placeholders(3, (key) => (
                                <LoadingSkeleton key={key} variant="row" width={340} />
                            ))}
                        </View>
                    ) : offlineEpisodes.length > 0 ? (
                        <View style={{ gap: 12 }}>
                            <AppText variant="caption">
                                {t('downloads-available-count', {
                                    count: offlineEpisodes.length,
                                    itemLabel:
                                        offlineEpisodes.length === 1 ? t('episode-singular') : t('episode-plural'),
                                })}
                            </AppText>
                            <ListCard>
                                {offlineEpisodes.map((episode) => (
                                    <Pressable
                                        key={episode.episodeId}
                                        accessibilityRole="button"
                                        style={({ pressed }) => [
                                            styles.offlineRow,
                                            pressed && { backgroundColor: colors.accent },
                                        ]}
                                        onPress={() => router.push(`/episodes/${episode.episodeId}`)}
                                    >
                                        <Image
                                            source={{ uri: episode.imageUrl || episode.podcastImageUrl }}
                                            style={[styles.offlineCover, { backgroundColor: colors.muted }]}
                                        />
                                        <View style={{ flex: 1, gap: 2 }}>
                                            <AppText variant="bodyStrong" style={{ fontSize: 14 }} numberOfLines={1}>
                                                {episode.name}
                                            </AppText>
                                            <AppText variant="caption" numberOfLines={1}>
                                                {episode.podcastName}
                                            </AppText>
                                        </View>
                                        <Ionicons name="play-circle" size={30} color={colors.primary} />
                                    </Pressable>
                                ))}
                            </ListCard>
                        </View>
                    ) : (
                        <EmptyState
                            icon="cloud-download-outline"
                            title={t('no-downloads', { defaultValue: 'Keine Downloads' })}
                            message={t('no-downloads-hint', {
                                defaultValue: 'Lade Episoden herunter, um sie offline zu hören.',
                            })}
                            action={
                                <Button
                                    variant="secondary"
                                    block={false}
                                    icon="cloud-outline"
                                    label={t('disable-offline-mode', { defaultValue: 'Online gehen' })}
                                    onPress={() => useStore.getState().setOfflineMode(false)}
                                />
                            }
                        />
                    )}
                </ScrollView>
            </Screen>
        )
    }

    const inProgress = (lastWatchedData.data ?? []).filter((item) =>
        isInProgress(item.episode, item.podcastEpisode.total_time),
    )

    // Online-Modus
    return (
        <Screen>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={[styles.content, { paddingBottom: contentPaddingBottom }]}
                refreshControl={
                    <RefreshControl
                        refreshing={isRefreshing}
                        onRefresh={onRefresh}
                        tintColor={colors.primary}
                        colors={[colors.primary]}
                        progressBackgroundColor={colors.card}
                    />
                }
            >
                <AppText variant="display" accessibilityRole="header">
                    {greeting}
                </AppText>

                {connectionError && (
                    <Notice
                        tone={connectionError === 'auth-required' ? 'warning' : 'destructive'}
                        icon={connectionError === 'auth-required' ? 'lock-closed-outline' : 'cloud-offline-outline'}
                        title={
                            connectionError === 'auth-required'
                                ? t('auth-required-banner-title', { defaultValue: 'Anmeldung erforderlich' })
                                : t('connection-error-title', { defaultValue: 'Verbindungsfehler' })
                        }
                        message={
                            connectionError === 'auth-required'
                                ? t('auth-required-banner-message', {
                                      defaultValue:
                                          'Der Server erfordert jetzt eine Anmeldung. Tippe hier um dich anzumelden.',
                                  })
                                : t('connection-error-message', {
                                      defaultValue:
                                          'Verbindung zum Server fehlgeschlagen. Tippe hier um es erneut zu versuchen.',
                                  })
                        }
                        onPress={handleReconnect}
                    />
                )}

                {(lastWatchedData.isLoading || inProgress.length > 0) && (
                    <View>
                        <SectionHeader title={t('continue-listening')} />
                        <Shelf>
                            {lastWatchedData.isLoading
                                ? placeholders(2, (key) => (
                                      <LoadingSkeleton key={key} variant="row" width={CONTINUE_CARD_WIDTH} />
                                  ))
                                : inProgress.map((d) => (
                                      <PodcastEpisodeCard
                                          podcastEpisode={d}
                                          key={`lastWatched${d.podcastEpisode.episode_id}`}
                                      />
                                  ))}
                        </Shelf>
                    </View>
                )}

                <View>
                    <SectionHeader title={t('new-episodes', { defaultValue: 'Neue Episoden' })} />
                    <Shelf>
                        {timelineData.isLoading
                            ? placeholders(4, (key) => <LoadingSkeleton key={key} />)
                            : timelineData.data?.data
                                  .slice(0, NEW_EPISODES)
                                  .map((d) => (
                                      <TimelineEpisodeCard
                                          episode={d}
                                          key={`timeline${d.podcast_episode.episode_id}`}
                                      />
                                  ))}
                    </Shelf>
                </View>

                <View>
                    <SectionHeader title={t('your-podcasts')} />
                    {!isLoading && data?.length === 0 ? (
                        <EmptyState icon="mic-outline" title={t('no-podcasts-title')} message={t('no-podcasts-body')} />
                    ) : (
                        <Shelf>
                            {isLoading
                                ? placeholders(4, (key) => <LoadingSkeleton key={key} width={PODCAST_CARD_WIDTH} />)
                                : data?.map((d) => <PodcastCard podcast={d} key={d.id} />)}
                        </Shelf>
                    )}
                </View>
            </ScrollView>
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: {
        paddingTop: 16,
        paddingHorizontal: SCREEN_PADDING,
        gap: 30,
    },
    offlineRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
    },
    offlineCover: {
        width: 48,
        height: 48,
        borderRadius: radius.md,
    },
})

export default HomeScreen
