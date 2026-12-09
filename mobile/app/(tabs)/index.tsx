import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { ConnectionNotice } from '@/components/home/ConnectionNotice'
import { OfflineHome } from '@/components/home/OfflineHome'
import { placeholders, Shelf } from '@/components/home/Shelf'
import { PODCAST_CARD_WIDTH, PodcastCard } from '@/components/PodcastCard'
import { CONTINUE_CARD_WIDTH, PodcastEpisodeCard } from '@/components/PodcastEpisodeCard'
import { TimelineEpisodeCard } from '@/components/TimelineEpisodeCard'
import { AppText } from '@/components/ui/AppText'
import { EmptyState } from '@/components/ui/Feedback'
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton'
import { Screen, SectionHeader } from '@/components/ui/Screen'
import { SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { problemOf, useServerStatus } from '@/hooks/useServerStatus'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { greetingKey } from '@/utils/greeting'
import { isInProgress } from '@/utils/progress'

const NEW_EPISODES = 10

const OnlineHome = () => {
    const serverUrl = useStore((state) => state.serverUrl)
    const username = useStore((state) => state.userProfile?.username ?? state.basicAuthUsername)
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { contentPaddingBottom } = useAudioPlayerPadding()
    const server = useServerStatus()

    const enabled = Boolean(serverUrl) && server.problem === null
    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled })
    const lastWatched = $api.useQuery('get', '/api/v1/podcasts/episode/lastwatched', {}, { enabled })
    const timeline = $api.useQuery(
        'get',
        '/api/v1/podcasts/timeline',
        { params: { query: { favoredOnly: false, notListened: false, favoredEpisodes: false } } },
        { enabled },
    )

    const refresh = useMutation({
        mutationFn: () => Promise.all([podcasts.refetch(), lastWatched.refetch(), timeline.refetch()]),
    })

    // A request the server refused tells as much as the explicit check.
    const problem = server.problem ?? problemOf(podcasts.error)
    const inProgress = (lastWatched.data ?? []).filter((item) =>
        isInProgress(item.episode, item.podcastEpisode.total_time),
    )
    const hour = new Date().getHours()
    const greeting = username ? t(greetingKey(hour), { name: username }) : t(`${greetingKey(hour)}-plain`)

    return (
        <Screen>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={[styles.content, { paddingBottom: contentPaddingBottom }]}
                refreshControl={
                    <RefreshControl
                        refreshing={refresh.isPending}
                        onRefresh={() => refresh.mutate()}
                        tintColor={colors.primary}
                        colors={[colors.primary]}
                        progressBackgroundColor={colors.card}
                    />
                }
            >
                <AppText variant="display" accessibilityRole="header">
                    {greeting}
                </AppText>

                {problem && <ConnectionNotice problem={problem} />}

                {(lastWatched.isLoading || inProgress.length > 0) && (
                    <View>
                        <SectionHeader title={t('continue-listening')} />
                        <Shelf>
                            {lastWatched.isLoading
                                ? placeholders(2, (key) => (
                                      <LoadingSkeleton key={key} variant="row" width={CONTINUE_CARD_WIDTH} />
                                  ))
                                : inProgress.map((item) => (
                                      <PodcastEpisodeCard podcastEpisode={item} key={item.podcastEpisode.episode_id} />
                                  ))}
                        </Shelf>
                    </View>
                )}

                <View>
                    <SectionHeader title={t('new-episodes', { defaultValue: 'Neue Episoden' })} />
                    <Shelf>
                        {timeline.isLoading
                            ? placeholders(4, (key) => <LoadingSkeleton key={key} />)
                            : timeline.data?.data
                                  .slice(0, NEW_EPISODES)
                                  .map((item) => (
                                      <TimelineEpisodeCard episode={item} key={item.podcast_episode.episode_id} />
                                  ))}
                    </Shelf>
                </View>

                <View>
                    <SectionHeader title={t('your-podcasts')} />
                    {!podcasts.isLoading && podcasts.data?.length === 0 ? (
                        <EmptyState icon="mic-outline" title={t('no-podcasts-title')} message={t('no-podcasts-body')} />
                    ) : (
                        <Shelf>
                            {podcasts.isLoading
                                ? placeholders(4, (key) => <LoadingSkeleton key={key} width={PODCAST_CARD_WIDTH} />)
                                : podcasts.data?.map((podcast) => <PodcastCard podcast={podcast} key={podcast.id} />)}
                        </Shelf>
                    )}
                </View>
            </ScrollView>
        </Screen>
    )
}

export default function HomeScreen() {
    const offlineMode = useStore((state) => state.offlineMode)
    return offlineMode ? <OfflineHome /> : <OnlineHome />
}

const styles = StyleSheet.create({
    content: {
        paddingTop: 16,
        paddingHorizontal: SCREEN_PADDING,
        gap: 30,
    },
})
