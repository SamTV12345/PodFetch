import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Image, ScrollView, Share, StyleSheet, View } from 'react-native'
import { PodcastEpisodeSlide } from '@/components/PodcastEpisodeSlide'
import { AppText } from '@/components/ui/AppText'
import { Button, IconButton } from '@/components/ui/Button'
import { ListCard } from '@/components/ui/Card'
import { Badge, EmptyState, LoadingView } from '@/components/ui/Feedback'
import { Screen, ScreenHeader, SectionHeader } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useDetailsPodcast } from '@/hooks/useDetailsPodcast'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'

/** Author and up to three distinct keywords, like the web's podcast header. */
const metaLine = (podcast: components['schemas']['PodcastDto']) =>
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

    const podcast = podcastDetailedData.data
    const episodes = dataEpisodes.data ?? []

    const toggleFavorite = () => {
        if (!podcast) return
        updateFavored.mutate({ body: { id: podcast.id, favored: !podcast.favorites } })
    }

    return (
        <Screen>
            <ScreenHeader
                trailing={
                    podcast && (
                        <>
                            <IconButton
                                icon={podcast.favorites ? 'heart' : 'heart-outline'}
                                color={podcast.favorites ? colors.primary : undefined}
                                accessibilityLabel={t(podcast.favorites ? 'remove-from-favorites' : 'add-to-favorites')}
                                aria-pressed={podcast.favorites}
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
                    )
                }
            />
            {podcastDetailedData.isLoading || !podcast ? (
                <LoadingView />
            ) : (
                <ScrollView
                    overScrollMode="never"
                    contentContainerStyle={[styles.content, { paddingBottom: isPlayerActive ? 110 : 32 }]}
                >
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

                    <View>
                        <SectionHeader title={t('episodes')} />
                        {dataEpisodes.isLoading ? (
                            <LoadingView style={{ padding: 24 }} />
                        ) : episodes.length === 0 ? (
                            <EmptyState icon="list-outline" title={t('no-episodes')} />
                        ) : (
                            <ListCard>
                                {episodes.map((d) => (
                                    <PodcastEpisodeSlide episode={d} podcast={podcast} key={d.podcastEpisode.id} />
                                ))}
                            </ListCard>
                        )}
                    </View>
                </ScrollView>
            )}
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: {
        paddingHorizontal: SCREEN_PADDING,
        paddingTop: 8,
        gap: 22,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 16,
    },
    cover: {
        width: 128,
        height: 128,
        borderRadius: radius.xl,
    },
    tags: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: -8,
    },
    actions: {
        flexDirection: 'row',
        gap: 10,
    },
})
