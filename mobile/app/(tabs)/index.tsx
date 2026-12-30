import { useMutation } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { ConnectionNotice } from '@/components/home/ConnectionNotice'
import { OfflineHome } from '@/components/home/OfflineHome'
import { CardShelf, placeholders, Shelf } from '@/components/home/Shelf'
import { PODCAST_CARD_WIDTH, PodcastCard } from '@/components/PodcastCard'
import { CONTINUE_CARD_WIDTH, PodcastEpisodeCard } from '@/components/PodcastEpisodeCard'
import { EPISODE_CARD_WIDTH, TimelineEpisodeCard } from '@/components/TimelineEpisodeCard'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { ListCard, ListRow } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/Feedback'
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton'
import { Screen, SectionHeader } from '@/components/ui/Screen'
import { SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useContinueListening } from '@/hooks/useContinueListening'
import { problemOf, useServerStatus } from '@/hooks/useServerStatus'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { greetingKey } from '@/utils/greeting'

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
    const started = useContinueListening(enabled)
    const timeline = $api.useQuery(
        'get',
        '/api/v1/podcasts/timeline',
        { params: { query: { favoredOnly: false, notListened: false, favoredEpisodes: false } } },
        { enabled },
    )

    const refresh = useMutation({
        mutationFn: () => Promise.all([podcasts.refetch(), started.refetch(), timeline.refetch()]),
    })

    // A request the server refused tells as much as the explicit check.
    const problem = server.problem ?? problemOf(podcasts.error)
    const inProgress = started.data ?? []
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
                <View style={styles.greeting}>
                    <AppText variant="display" accessibilityRole="header" style={{ flex: 1 }}>
                        {greeting}
                    </AppText>
                    <IconButton icon="search" accessibilityLabel={t('search')} onPress={() => router.push('/search')} />
                </View>

                {problem && <ConnectionNotice problem={problem} />}

                {(started.isLoading || inProgress.length > 0) && (
                    <View>
                        <SectionHeader title={t('continue-listening')} />
                        {started.isLoading ? (
                            <Shelf>
                                {placeholders(2, (key) => (
                                    <LoadingSkeleton key={key} variant="row" width={CONTINUE_CARD_WIDTH} />
                                ))}
                            </Shelf>
                        ) : (
                            <CardShelf
                                items={inProgress}
                                cardWidth={CONTINUE_CARD_WIDTH}
                                keyExtractor={(item) => item.podcastEpisode.episode_id}
                                renderItem={({ item }) => <PodcastEpisodeCard podcastEpisode={item} />}
                                onEndReached={() => {
                                    if (started.hasNextPage && !started.isFetchingNextPage) started.fetchNextPage()
                                }}
                            />
                        )}
                    </View>
                )}

                <View>
                    <SectionHeader title={t('new-episodes', { defaultValue: 'Neue Episoden' })} />
                    {timeline.isLoading ? (
                        <Shelf>
                            {placeholders(4, (key) => (
                                <LoadingSkeleton key={key} />
                            ))}
                        </Shelf>
                    ) : (
                        <CardShelf
                            items={timeline.data?.data.slice(0, NEW_EPISODES) ?? []}
                            cardWidth={EPISODE_CARD_WIDTH}
                            keyExtractor={(item) => item.podcast_episode.episode_id}
                            renderItem={({ item }) => <TimelineEpisodeCard episode={item} />}
                        />
                    )}
                </View>

                <ListCard>
                    <ListRow
                        icon="list-outline"
                        title={t('playlists')}
                        subtitle={t('playlists-hint')}
                        onPress={() => router.push('/playlists')}
                    />
                </ListCard>

                <View>
                    <SectionHeader
                        title={t('your-podcasts')}
                        actionLabel={podcasts.data?.length ? t('see-all') : undefined}
                        onAction={() => router.push('/(tabs)/library')}
                    />
                    {!podcasts.isLoading && podcasts.data?.length === 0 ? (
                        <EmptyState icon="mic-outline" title={t('no-podcasts-title')} message={t('no-podcasts-body')} />
                    ) : podcasts.isLoading ? (
                        <Shelf>
                            {placeholders(4, (key) => (
                                <LoadingSkeleton key={key} width={PODCAST_CARD_WIDTH} />
                            ))}
                        </Shelf>
                    ) : (
                        <CardShelf
                            items={podcasts.data ?? []}
                            cardWidth={PODCAST_CARD_WIDTH}
                            keyExtractor={(podcast) => podcast.id}
                            renderItem={({ item }) => <PodcastCard podcast={item} />}
                        />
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
    greeting: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    content: {
        paddingTop: 16,
        paddingHorizontal: SCREEN_PADDING,
        gap: 30,
    },
})
