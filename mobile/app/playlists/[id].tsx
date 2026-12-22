import { useLocalSearchParams } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { $api } from '@/client'
import { EpisodeList } from '@/components/EpisodeList'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { EmptyState, LoadingView, Notice } from '@/components/ui/Feedback'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { SCREEN_PADDING } from '@/constants/theme'
import { useStore } from '@/store/store'
import { shuffled } from '@/utils/shuffle'

/** A playlist: its episodes in order, played one after the other or shuffled. */
export default function PlaylistScreen() {
    const { t } = useTranslation()
    const { id = '' } = useLocalSearchParams<{ id: string }>()
    const playList = useStore((state) => state.playList)
    const playlist = $api.useQuery('get', '/api/v1/playlist/{playlist_id}', { params: { path: { playlist_id: id } } })
    // The items only name their podcast's id.
    const podcasts = $api.useQuery('get', '/api/v1/podcasts')
    const items = (playlist.data?.items ?? []).map((item) => ({
        ...item,
        podcast: podcasts.data?.find((podcast) => podcast.id === item.podcastEpisode.podcast_id),
    }))

    if (playlist.isLoading) {
        return (
            <Screen>
                <ScreenHeader />
                <LoadingView />
            </Screen>
        )
    }

    if (!playlist.data) {
        return (
            <Screen>
                <ScreenHeader />
                <Notice
                    tone="destructive"
                    message={t('load-failed')}
                    onPress={() => playlist.refetch()}
                    style={{ margin: SCREEN_PADDING }}
                />
            </Screen>
        )
    }

    return (
        <Screen>
            <ScreenHeader />
            <EpisodeList
                items={items}
                header={
                    <View style={{ gap: 18, marginBottom: 14 }}>
                        <View style={{ gap: 6 }}>
                            <AppText variant="display" accessibilityRole="header">
                                {playlist.data.name}
                            </AppText>
                            <AppText variant="caption">{t('episode-count', { count: items.length })}</AppText>
                        </View>
                        {items.length > 0 && (
                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <Button
                                    icon="play"
                                    label={t('play-all')}
                                    onPress={() => playList(items, 0)}
                                    style={{ flex: 1 }}
                                />
                                <Button
                                    variant="secondary"
                                    icon="shuffle"
                                    label={t('shuffle-play')}
                                    onPress={() => playList(shuffled(items), 0)}
                                    style={{ flex: 1 }}
                                />
                            </View>
                        )}
                    </View>
                }
                empty={<EmptyState icon="list-outline" title={t('playlist-empty-title')} />}
            />
        </Screen>
    )
}
