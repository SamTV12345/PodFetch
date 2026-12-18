import { router } from 'expo-router'
import { startTransition, useOptimistic } from 'react'
import { useTranslation } from 'react-i18next'
import { FlatList, Image, Share, StyleSheet, View } from 'react-native'
import { PodcastEpisodeSlide } from '@/components/PodcastEpisodeSlide'
import { AppText } from '@/components/ui/AppText'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, LoadingView } from '@/components/ui/Feedback'
import { Screen, ScreenHeader, SectionHeader } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useDetailsPodcast } from '@/hooks/useDetailsPodcast'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { log } from '@/utils/log'

type Podcast = components['schemas']['PodcastDto']

/** Author and up to three distinct keywords, like the web's podcast header. */
const metaLine = (podcast: Podcast) =>
    [podcast.author, ...new Set(podcast.keywords?.split(',').map((keyword) => keyword.trim()))]
        .filter(Boolean)
        .slice(0, 4)
        .join(' · ')

export default function PodcastDetailScreen() {
    const { podcastDetailedData, dataEpisodes, updateFavored } = useDetailsPodcast()
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { isPlayerActive } = useAudioPlayerPadding()
    const playEpisode = useStore((state) => state.playEpisode)
    // Download and duration settings are instance-wide, so only admins change them, and they need the server.
    const canConfigure = useStore((state) => state.userProfile?.role === 'admin' && !state.offlineMode)

    const podcast = podcastDetailedData.data
    const episodes = dataEpisodes.data ?? []
    // The heart flips at once; React drops the optimistic value if saving fails.
    const [favored, setOptimisticFavored] = useOptimistic(podcast?.favorites ?? false)

    const toggleFavorite = () => {
        if (!podcast) return
        startTransition(async () => {
            setOptimisticFavored(!favored)
            try {
                await updateFavored.mutateAsync({ body: { id: podcast.id, favored: !favored } })
            } catch (error) {
                log.error('Could not change favorite:', error)
            }
        })
    }

    if (podcastDetailedData.isLoading || !podcast) {
        return (
            <Screen>
                <ScreenHeader />
                <LoadingView />
            </Screen>
        )
    }

    const header = (
        <View style={{ gap: 22 }}>
            <View style={styles.header}>
                <Image src={podcast.image_url} style={[styles.cover, { backgroundColor: colors.muted }]} />
                <View style={{ flex: 1, gap: 6 }}>
                    {!!metaLine(podcast) && (
                        <AppText variant="caption" numberOfLines={2}>
                            {metaLine(podcast)}
                        </AppText>
                    )}
                    <AppText variant="display" style={{ fontSize: 24, lineHeight: 30 }} numberOfLines={4}>
                        {podcast.name}
                    </AppText>
                </View>
            </View>

            {podcast.tags.length > 0 && (
                <View style={styles.tags}>
                    {podcast.tags.map((tag) => (
                        <Badge key={tag.id} label={tag.name} />
                    ))}
                </View>
            )}

            <View style={styles.actions}>
                <Button
                    icon="play"
                    label={t('play-latest')}
                    disabled={episodes.length === 0}
                    onPress={() => {
                        const latest = episodes[0]
                        if (latest) playEpisode(latest.podcastEpisode, podcast, latest.podcastHistoryItem)
                    }}
                    style={{ flex: 1 }}
                />
                <Button
                    variant="secondary"
                    icon="information-circle-outline"
                    label={t('about')}
                    block={false}
                    onPress={() => router.push({ pathname: '/podcasts/[id]/info', params: { id: podcast.id } })}
                />
            </View>

            {canConfigure && (
                <View style={{ gap: 10 }}>
                    <Button
                        variant="secondary"
                        icon="timer-outline"
                        label={t('episode-length')}
                        onPress={() => router.push({ pathname: '/podcasts/[id]/duration', params: { id: podcast.id } })}
                    />
                    <Button
                        variant="secondary"
                        icon="download-outline"
                        label={t('download-quality')}
                        onPress={() => router.push({ pathname: '/podcasts/[id]/download', params: { id: podcast.id } })}
                    />
                </View>
            )}

            <SectionHeader title={t('episodes')} />
        </View>
    )

    return (
        <Screen>
            <ScreenHeader
                trailing={
                    <>
                        <IconButton
                            icon={favored ? 'heart' : 'heart-outline'}
                            color={favored ? colors.primary : undefined}
                            accessibilityLabel={t(favored ? 'remove-from-favorites' : 'add-to-favorites')}
                            aria-pressed={favored}
                            onPress={toggleFavorite}
                        />
                        <IconButton
                            icon="share-outline"
                            accessibilityLabel={t('share')}
                            onPress={() => {
                                Share.share({
                                    message: t('share-podcast', { podcast: podcast.name, url: podcast.rssfeed }),
                                })
                            }}
                        />
                    </>
                }
            />
            {/* Virtualized: a podcast can have hundreds of episodes. */}
            <FlatList
                data={episodes}
                keyExtractor={(item) => item.podcastEpisode.id}
                renderItem={({ item, index }) => (
                    <View
                        style={[
                            styles.segment,
                            { backgroundColor: colors.card, borderColor: colors.border },
                            index === 0 && styles.first,
                            index === episodes.length - 1 && styles.last,
                        ]}
                    >
                        {index > 0 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
                        <PodcastEpisodeSlide episode={item} podcast={podcast} />
                    </View>
                )}
                ListHeaderComponent={header}
                ListHeaderComponentStyle={{ marginBottom: 4 }}
                ListEmptyComponent={
                    dataEpisodes.isLoading ? (
                        <LoadingView style={{ padding: 24 }} />
                    ) : (
                        <EmptyState icon="list-outline" title={t('no-episodes')} />
                    )
                }
                overScrollMode="never"
                contentContainerStyle={[styles.content, { paddingBottom: isPlayerActive ? 110 : 32 }]}
            />
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: { paddingHorizontal: SCREEN_PADDING, paddingTop: 8 },
    header: { flexDirection: 'row', alignItems: 'flex-end', gap: 16 },
    cover: { width: 128, height: 128, borderRadius: radius.xl },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -8 },
    actions: { flexDirection: 'row', gap: 10 },
    // The rows together look like one ListCard.
    segment: { borderLeftWidth: 1, borderRightWidth: 1, overflow: 'hidden' },
    first: { borderTopWidth: 1, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
    last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
    divider: { height: StyleSheet.hairlineWidth },
})
