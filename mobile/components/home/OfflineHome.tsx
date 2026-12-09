import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { FlatList, Image, Pressable, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { EmptyState, Notice } from '@/components/ui/Feedback'
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton'
import { Screen } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useDownloadedEpisodes } from '@/hooks/useDownloads'
import { useTheme } from '@/hooks/useTheme'
import type { DownloadedEpisode } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { placeholders } from './Shelf'

const OfflineEpisodeRow = ({ episode }: { episode: DownloadedEpisode }) => {
    const { colors } = useTheme()
    return (
        <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? colors.accent : colors.card, borderColor: colors.border },
            ]}
            onPress={() => router.push(`/episodes/${episode.episodeId}`)}
        >
            <Image
                source={{ uri: episode.imageUrl || episode.podcastImageUrl }}
                style={[styles.cover, { backgroundColor: colors.muted }]}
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
    )
}

/** Home in offline mode: only what is on the device. */
export const OfflineHome = () => {
    const { t } = useTranslation()
    const { contentPaddingBottom } = useAudioPlayerPadding()
    const { episodes, isLoading } = useDownloadedEpisodes()

    const header = (
        <View style={{ gap: 20 }}>
            <AppText variant="display" accessibilityRole="header">
                {t('offline-downloads', { defaultValue: 'Deine Downloads' })}
            </AppText>
            <Notice
                tone="warning"
                icon="cloud-offline-outline"
                message={t('offline-mode-active', { defaultValue: 'Offline-Modus aktiv' })}
                onPress={() => router.push('/(tabs)/settings')}
            />
            {episodes.length > 0 && (
                <AppText variant="caption">
                    {t('downloads-available-count', {
                        count: episodes.length,
                        itemLabel: episodes.length === 1 ? t('episode-singular') : t('episode-plural'),
                    })}
                </AppText>
            )}
        </View>
    )

    return (
        <Screen>
            <FlatList
                data={episodes}
                keyExtractor={(episode) => episode.episodeId}
                renderItem={({ item }) => <OfflineEpisodeRow episode={item} />}
                ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
                ListHeaderComponent={header}
                ListHeaderComponentStyle={{ marginBottom: 12 }}
                ListEmptyComponent={
                    isLoading ? (
                        <View style={{ gap: 10 }}>
                            {placeholders(3, (key) => (
                                <LoadingSkeleton key={key} variant="row" width={340} />
                            ))}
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
                    )
                }
                contentContainerStyle={[styles.content, { paddingBottom: contentPaddingBottom }]}
            />
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: { paddingTop: 16, paddingHorizontal: SCREEN_PADDING },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
    },
    cover: { width: 48, height: 48, borderRadius: radius.md },
})
