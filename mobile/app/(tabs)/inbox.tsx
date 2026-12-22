import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, FlatList, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { TriageRow } from '@/components/TriageRow'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { EmptyState, LoadingView, Notice } from '@/components/ui/Feedback'
import { Screen } from '@/components/ui/Screen'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useTheme } from '@/hooks/useTheme'
import { useInbox, useTriage } from '@/hooks/useTriage'
import { useStore } from '@/store/store'

/** New episodes to decide about, and the waiting list of those that were picked. */
export default function InboxScreen() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { listPaddingBottom } = useAudioPlayerPadding()
    const online = useStore((state) => Boolean(state.serverUrl) && !state.offlineMode)
    const [list, setList] = useState<'inbox' | 'waiting-list'>('inbox')
    const showsInbox = list === 'inbox'

    const inbox = useInbox(online)
    const waitingList = $api.useQuery('get', '/api/v1/episodes/waiting-list', {}, { enabled: online && !showsInbox })
    // The episodes only name their podcast's id.
    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled: online })
    const { decide, clearInbox, isPending } = useTriage()

    const query = showsInbox ? inbox : waitingList
    const items = (showsInbox ? inbox.data?.pages.flat() : waitingList.data) ?? []

    const confirmClear = () =>
        Alert.alert(t('clear-inbox'), t('clear-inbox-confirm'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('clear-inbox'), style: 'destructive', onPress: clearInbox },
        ])

    const actionsFor = (id: string) => [
        showsInbox
            ? { icon: 'add-circle-outline' as const, label: t('triage-queue'), onPress: () => decide(id, 'queued') }
            : { icon: 'archive-outline' as const, label: t('triage-archive'), onPress: () => decide(id, 'archived') },
        { icon: 'close' as const, label: t('triage-dismiss'), onPress: () => decide(id, 'dismissed') },
    ]

    const empty = !online ? (
        <EmptyState icon="cloud-offline-outline" title={t('inbox-offline')} />
    ) : query.isError ? (
        <Notice tone="destructive" message={t('inbox-load-failed')} onPress={() => query.refetch()} />
    ) : query.isLoading ? (
        <LoadingView />
    ) : (
        <EmptyState
            icon={showsInbox ? 'mail-open-outline' : 'time-outline'}
            title={t(showsInbox ? 'inbox-empty' : 'waiting-list-empty')}
        />
    )

    return (
        <Screen>
            <FlatList
                data={online ? items : []}
                keyExtractor={(item) => item.podcastEpisode.id}
                renderItem={({ item, index }) => (
                    <View
                        style={[
                            styles.segment,
                            { backgroundColor: colors.card, borderColor: colors.border },
                            index === 0 && styles.first,
                            index === items.length - 1 && styles.last,
                        ]}
                    >
                        <TriageRow
                            item={item}
                            podcast={podcasts.data?.find((podcast) => podcast.id === item.podcastEpisode.podcast_id)}
                            actions={actionsFor(item.podcastEpisode.id)}
                            disabled={isPending}
                        />
                    </View>
                )}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <AppText variant="display" accessibilityRole="header">
                            {t('inbox')}
                        </AppText>
                        <SegmentedControl
                            segments={[
                                { value: 'inbox', label: t('inbox'), icon: 'mail-outline' },
                                { value: 'waiting-list', label: t('waiting-list'), icon: 'time-outline' },
                            ]}
                            value={list}
                            onChange={setList}
                        />
                        {showsInbox && online && items.length > 0 && (
                            <Button
                                variant="secondary"
                                size="sm"
                                block={false}
                                label={t('clear-inbox')}
                                disabled={isPending}
                                onPress={confirmClear}
                            />
                        )}
                    </View>
                }
                ListEmptyComponent={empty}
                refreshing={query.isRefetching}
                onRefresh={() => query.refetch()}
                onEndReached={() => {
                    if (showsInbox && inbox.hasNextPage && !inbox.isFetchingNextPage) inbox.fetchNextPage()
                }}
                overScrollMode="never"
                contentContainerStyle={[styles.content, { paddingBottom: listPaddingBottom }]}
            />
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: { paddingHorizontal: SCREEN_PADDING, paddingTop: 16 },
    header: { gap: 16, marginBottom: 16, alignItems: 'stretch' },
    // The rows together look like one ListCard.
    segment: {
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    first: { borderTopWidth: 1, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
    last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
})
