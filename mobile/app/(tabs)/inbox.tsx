import { useTranslation } from 'react-i18next'
import { Alert, FlatList, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { TriageRow } from '@/components/TriageRow'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { EmptyState, LoadingView, Notice } from '@/components/ui/Feedback'
import { Screen } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useTheme } from '@/hooks/useTheme'
import { useInbox, useTriage } from '@/hooks/useTriage'
import { useStore } from '@/store/store'

/** New episodes to decide about. */
export default function InboxScreen() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { listPaddingBottom } = useAudioPlayerPadding()
    const online = useStore((state) => Boolean(state.serverUrl) && !state.offlineMode)

    const inbox = useInbox(online)
    // The episodes only name their podcast's id.
    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled: online })
    const { decide, clearInbox, isPending } = useTriage()

    const items = (online && inbox.data?.pages.flat()) || []

    const confirmClear = () =>
        Alert.alert(t('clear-inbox'), t('clear-inbox-confirm'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('clear-inbox'), style: 'destructive', onPress: clearInbox },
        ])

    const actionsFor = (id: string) => [
        { icon: 'add-circle-outline' as const, label: t('triage-queue'), onPress: () => decide(id, 'queued') },
        { icon: 'close' as const, label: t('triage-dismiss'), onPress: () => decide(id, 'dismissed') },
    ]

    const empty = !online ? (
        <EmptyState icon="cloud-offline-outline" title={t('inbox-offline')} />
    ) : inbox.isError ? (
        <Notice tone="destructive" message={t('inbox-load-failed')} onPress={() => inbox.refetch()} />
    ) : inbox.isLoading ? (
        <LoadingView />
    ) : (
        <EmptyState icon="mail-open-outline" title={t('inbox-empty')} />
    )

    return (
        <Screen>
            <FlatList
                data={items}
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
                        {items.length > 0 && (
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
                refreshing={inbox.isRefetching}
                onRefresh={() => inbox.refetch()}
                onEndReached={() => {
                    if (inbox.hasNextPage && !inbox.isFetchingNextPage) inbox.fetchNextPage()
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
