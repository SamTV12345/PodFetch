import { useRouter } from 'expo-router'
import React from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, FlatList, Image, Pressable, StyleSheet, View } from 'react-native'
import { OfflineIndicator } from '@/components/OfflineIndicator'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { EmptyState, Notice } from '@/components/ui/Feedback'
import { Screen } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING, type Theme } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { formatBytes, useDownloadedEpisodes } from '@/hooks/useDownloads'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useSync } from '@/hooks/useSync'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'
import type { DownloadedEpisode } from '@/store/offlineStore'
import { useStore } from '@/store/store'

export default function DownloadsScreen() {
    const { t, i18n } = useTranslation()
    const router = useRouter()
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const { episodes, isLoading, totalSize, deleteEpisode, clearAll, refresh } = useDownloadedEpisodes()
    const { isOnline } = useNetworkStatus()
    const { pendingCount, syncAll, isSyncing } = useSync()
    const offlineMode = useStore((state) => state.offlineMode)
    const { listPaddingBottom } = useAudioPlayerPadding()

    const handlePlayEpisode = (episode: DownloadedEpisode) => {
        router.push(`/episodes/${episode.episodeId}`)
    }

    const handleDeleteEpisode = (episode: DownloadedEpisode) => {
        Alert.alert(t('download-delete-title'), t('download-delete-episode-confirm', { name: episode.name }), [
            { text: t('cancel'), style: 'cancel' },
            {
                text: t('delete'),
                style: 'destructive',
                onPress: () => deleteEpisode(episode.episodeId),
            },
        ])
    }

    const handleClearAll = () => {
        if (episodes.length === 0) return

        Alert.alert(t('downloads-delete-all-title'), t('downloads-delete-all-message', { count: episodes.length }), [
            { text: t('cancel'), style: 'cancel' },
            {
                text: t('delete-all'),
                style: 'destructive',
                onPress: clearAll,
            },
        ])
    }

    const renderEpisode = ({ item, index }: { item: DownloadedEpisode; index: number }) => (
        <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [
                styles.row,
                index === 0 && styles.rowFirst,
                index === episodes.length - 1 && styles.rowLast,
                index > 0 && styles.rowDivider,
                pressed && { backgroundColor: colors.accent },
            ]}
            onPress={() => handlePlayEpisode(item)}
        >
            <Image source={{ uri: item.imageUrl || item.podcastImageUrl }} style={styles.cover} />
            <View style={styles.rowText}>
                <AppText variant="bodyStrong" style={{ fontSize: 14, lineHeight: 18 }} numberOfLines={2}>
                    {item.name}
                </AppText>
                <AppText variant="caption" numberOfLines={1}>
                    {item.podcastName}
                </AppText>
                <AppText variant="caption" tone="subtle" style={{ fontSize: 12 }}>
                    {formatBytes(item.fileSize)} · {new Date(item.downloadedAt).toLocaleDateString(i18n.language)}
                </AppText>
            </View>
            <IconButton
                icon="trash-outline"
                variant="ghost"
                size={36}
                iconSize={18}
                color={colors.mutedForeground}
                accessibilityLabel={t('delete')}
                onPress={() => handleDeleteEpisode(item)}
            />
        </Pressable>
    )

    return (
        <Screen>
            <View style={styles.header}>
                <View style={{ flex: 1, gap: 4 }}>
                    <AppText variant="display" accessibilityRole="header">
                        {t('downloads')}
                    </AppText>
                    <AppText variant="caption">
                        {t('downloads-count', {
                            count: episodes.length,
                            itemLabel: episodes.length === 1 ? t('episode-singular') : t('episode-plural'),
                        })}{' '}
                        · {formatBytes(totalSize)}
                    </AppText>
                </View>

                {episodes.length > 0 && (
                    <IconButton
                        icon="trash-bin-outline"
                        color={colors.destructive}
                        accessibilityLabel={t('delete-all')}
                        onPress={handleClearAll}
                    />
                )}
            </View>

            <View style={styles.banners}>
                {offlineMode && (
                    <Notice tone="warning" icon="cloud-offline-outline" message={t('offline-downloads-only')} />
                )}

                <OfflineIndicator showSyncButton={false} />

                {pendingCount > 0 && isOnline && (
                    <Notice
                        tone="success"
                        icon={isSyncing ? 'sync' : 'cloud-upload-outline'}
                        message={isSyncing ? t('syncing') : t('sync-progress-items', { count: pendingCount })}
                        onPress={isSyncing ? undefined : syncAll}
                    />
                )}
            </View>

            <FlatList
                data={episodes}
                keyExtractor={(item) => item.episodeId}
                renderItem={renderEpisode}
                ListEmptyComponent={
                    !isLoading ? (
                        <EmptyState
                            icon="cloud-download-outline"
                            title={t('no-downloads')}
                            message={t('no-downloads-hint')}
                        />
                    ) : null
                }
                contentContainerStyle={[styles.list, { paddingBottom: listPaddingBottom }]}
                onRefresh={refresh}
                refreshing={isLoading}
            />
        </Screen>
    )
}

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        header: {
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 12,
            paddingHorizontal: SCREEN_PADDING,
            paddingTop: 16,
            paddingBottom: 16,
        },
        banners: {
            paddingHorizontal: SCREEN_PADDING,
            gap: 10,
            marginBottom: 6,
        },
        list: {
            paddingHorizontal: SCREEN_PADDING,
            paddingTop: 8,
        },
        // The rows form one card, like the web's ListCard.
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 12,
            backgroundColor: colors.card,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: colors.border,
        },
        rowFirst: {
            borderTopWidth: 1,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
        },
        rowLast: {
            borderBottomWidth: 1,
            borderBottomLeftRadius: radius.xl,
            borderBottomRightRadius: radius.xl,
        },
        rowDivider: {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.border,
        },
        cover: {
            width: 56,
            height: 56,
            borderRadius: radius.md,
            backgroundColor: colors.muted,
        },
        rowText: {
            flex: 1,
            gap: 2,
        },
    })
