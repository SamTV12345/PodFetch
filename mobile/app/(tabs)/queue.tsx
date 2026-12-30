import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native'
import { $api } from '@/client'
import { TriageRow } from '@/components/TriageRow'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { ListCard, ListRow } from '@/components/ui/Card'
import { EmptyState, LoadingView, Notice } from '@/components/ui/Feedback'
import { DragHandle, ReorderableList } from '@/components/ui/ReorderableList'
import { Screen } from '@/components/ui/Screen'
import { Sheet } from '@/components/ui/Sheet'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useTheme } from '@/hooks/useTheme'
import { useTriage, useWaitingList } from '@/hooks/useTriage'
import { useStore } from '@/store/store'
import { remainingMinutes, sorted, WAITING_LIST_ORDERS, type WaitingListOrder } from '@/utils/waitingList'

const SORT_LABEL: Record<WaitingListOrder, string> = {
    newest: 'sort-newest',
    oldest: 'sort-oldest',
    shortest: 'sort-shortest',
}

/** The episodes picked from the inbox, in the order they play. */
export default function QueueScreen() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { fontScale } = useWindowDimensions()
    const { listPaddingBottom } = useAudioPlayerPadding()
    const online = useStore((state) => Boolean(state.serverUrl) && !state.offlineMode)
    const playList = useStore((state) => state.playList)
    const [menuOpen, setMenuOpen] = useState(false)

    const { query, arrange, clear } = useWaitingList(online)
    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled: online })
    const { decide, isPending } = useTriage()
    const items = (online && query.data) || []

    // Tabs stay mounted: episodes finished or picked in the meantime show up here.
    const { refetch } = query
    useFocusEffect(
        useCallback(() => {
            if (online) refetch()
        }, [online, refetch]),
    )

    const podcastOf = (id: string) => podcasts.data?.find((podcast) => podcast.id === id)
    const playFrom = (index: number) =>
        playList(
            items.map((item) => ({ ...item, podcast: podcastOf(item.podcastEpisode.podcast_id) })),
            index,
        )

    const confirmClear = () => {
        setMenuOpen(false)
        Alert.alert(t('clear-waiting-list'), t('clear-waiting-list-confirm'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('clear-waiting-list'), style: 'destructive', onPress: clear },
        ])
    }

    const minutes = remainingMinutes(items)
    const left =
        minutes >= 60
            ? t('hours-minutes-left', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
            : t('minutes-remaining-short', { minutes })

    const empty = !online ? (
        <EmptyState icon="cloud-offline-outline" title={t('waiting-list-offline')} />
    ) : query.isError ? (
        <Notice tone="destructive" message={t('inbox-load-failed')} onPress={() => query.refetch()} />
    ) : query.isLoading ? (
        <LoadingView />
    ) : (
        <EmptyState icon="list-outline" title={t('waiting-list-empty')} />
    )

    // Two lines of title, one of details and the progress bar, however large the text is.
    const rowHeight = Math.round(32 + 61 * fontScale)

    return (
        <Screen>
            <ReorderableList
                data={items}
                rowHeight={rowHeight}
                bottomInset={listPaddingBottom}
                onReorder={arrange}
                keyExtractor={(item) => item.podcastEpisode.id}
                renderItem={({ item, index }) => (
                    <View
                        style={[
                            styles.segment,
                            { height: rowHeight, backgroundColor: colors.card, borderColor: colors.border },
                            index === 0 && styles.first,
                            index === items.length - 1 && styles.last,
                        ]}
                    >
                        <TriageRow
                            item={item}
                            podcast={podcastOf(item.podcastEpisode.podcast_id)}
                            leading={<DragHandle index={index} label={item.podcastEpisode.name} />}
                            onPlay={() => playFrom(index)}
                            disabled={isPending}
                            actions={[
                                {
                                    icon: 'archive-outline',
                                    label: t('triage-archive'),
                                    onPress: () => decide(item.podcastEpisode.id, 'archived'),
                                },
                                {
                                    icon: 'close',
                                    label: t('triage-dismiss'),
                                    onPress: () => decide(item.podcastEpisode.id, 'dismissed'),
                                },
                            ]}
                        />
                    </View>
                )}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <View style={{ flex: 1, gap: 2 }}>
                            <AppText variant="display" accessibilityRole="header">
                                {t('waiting-list')}
                            </AppText>
                            {items.length > 0 && (
                                <AppText variant="caption">
                                    {[t('episode-count', { count: items.length }), minutes > 0 && left]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </AppText>
                            )}
                        </View>
                        {items.length > 0 && (
                            <IconButton
                                icon="ellipsis-horizontal"
                                accessibilityLabel={t('more')}
                                onPress={() => setMenuOpen(true)}
                            />
                        )}
                    </View>
                }
                ListEmptyComponent={empty}
                refreshing={query.isRefetching}
                onRefresh={() => query.refetch()}
                overScrollMode="never"
                contentContainerStyle={[styles.content, { paddingBottom: listPaddingBottom }]}
            />

            <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={t('waiting-list')}>
                <View style={{ padding: 18, gap: 18 }}>
                    <ListCard>
                        {WAITING_LIST_ORDERS.map((order) => (
                            <ListRow
                                key={order}
                                icon="swap-vertical-outline"
                                title={t(SORT_LABEL[order])}
                                chevron={false}
                                onPress={() => {
                                    setMenuOpen(false)
                                    arrange(sorted(items, order))
                                }}
                            />
                        ))}
                    </ListCard>
                    <ListCard>
                        <ListRow
                            icon="trash-outline"
                            title={t('clear-waiting-list')}
                            destructive
                            chevron={false}
                            onPress={confirmClear}
                        />
                    </ListCard>
                </View>
            </Sheet>
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: { paddingHorizontal: SCREEN_PADDING, paddingTop: 16 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
    // The rows together look like one ListCard.
    segment: {
        justifyContent: 'center',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    first: { borderTopWidth: 1, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
    last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
})
