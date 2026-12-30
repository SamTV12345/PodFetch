import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FlatList, StyleSheet, Switch, useWindowDimensions, View } from 'react-native'
import { $api } from '@/client'
import { PodcastTile } from '@/components/PodcastTile'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { ListCard, ListRow } from '@/components/ui/Card'
import { EmptyState, LoadingView, Notice } from '@/components/ui/Feedback'
import { Screen } from '@/components/ui/Screen'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Sheet } from '@/components/ui/Sheet'
import { TextField } from '@/components/ui/TextField'
import { SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { gridColumns, LIBRARY_SORTS, type LibrarySort, libraryPodcasts } from '@/utils/library'

const GAP = 14

const SORT_LABEL: Record<LibrarySort, string> = {
    name: 'library-sort-name',
    updated: 'library-sort-updated',
    unplayed: 'library-sort-unplayed',
}

/** Every subscribed podcast as a grid of covers, with the number of unplayed episodes. */
export default function LibraryScreen() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { width } = useWindowDimensions()
    const { listPaddingBottom } = useAudioPlayerPadding()
    const online = useStore((state) => Boolean(state.serverUrl) && !state.offlineMode)
    const { sort, showTitles } = useStore((state) => state.libraryView)
    const setLibraryView = useStore((state) => state.setLibraryView)
    const [search, setSearch] = useState('')
    const [optionsOpen, setOptionsOpen] = useState(false)

    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled: online })
    // A server that doesn't know the overview yet only costs the numbers.
    const overview = $api.useQuery('get', '/api/v1/podcasts/overview', {}, { enabled: online, retry: false })

    // Tabs stay mounted: what was played in the meantime is no longer counted.
    const { refetch: refetchOverview } = overview
    useFocusEffect(
        useCallback(() => {
            if (online) refetchOverview()
        }, [online, refetchOverview]),
    )

    const all = (online && podcasts.data) || []
    const items = libraryPodcasts(all, overview.data ?? [], search, sort)

    const inner = width - 2 * SCREEN_PADDING
    const columns = gridColumns(inner, GAP)
    const size = Math.floor((inner - (columns - 1) * GAP) / columns)

    const empty = !online ? (
        <EmptyState icon="cloud-offline-outline" title={t('library-offline')} />
    ) : podcasts.isError ? (
        <Notice tone="destructive" message={t('library-load-failed')} onPress={() => podcasts.refetch()} />
    ) : podcasts.isLoading ? (
        <LoadingView />
    ) : all.length === 0 ? (
        <EmptyState icon="mic-outline" title={t('no-podcasts-title')} message={t('no-podcasts-body')} />
    ) : (
        <EmptyState icon="search-outline" title={t('library-no-match')} />
    )

    return (
        <Screen>
            <FlatList
                // A FlatList can't change its number of columns, e.g. when a tablet is turned.
                key={columns}
                numColumns={columns}
                data={items}
                keyExtractor={(item) => item.podcast.id}
                renderItem={({ item }) => (
                    <PodcastTile podcast={item.podcast} unplayed={item.unplayed} size={size} showTitle={showTitles} />
                )}
                columnWrapperStyle={{ gap: GAP }}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <View style={styles.title}>
                            <View style={{ flex: 1, gap: 2 }}>
                                <AppText variant="display" accessibilityRole="header">
                                    {t('library')}
                                </AppText>
                                {all.length > 0 && (
                                    <AppText variant="caption">{t('podcasts-count', { count: all.length })}</AppText>
                                )}
                            </View>
                            <IconButton
                                icon="options-outline"
                                accessibilityLabel={t('library-view')}
                                onPress={() => setOptionsOpen(true)}
                            />
                        </View>
                        {all.length > 0 && (
                            <TextField
                                icon="search"
                                placeholder={t('library-search')}
                                value={search}
                                onChangeText={setSearch}
                                autoCorrect={false}
                                clearButtonMode="while-editing"
                                returnKeyType="search"
                            />
                        )}
                    </View>
                }
                ListEmptyComponent={empty}
                refreshing={podcasts.isRefetching}
                onRefresh={() => {
                    podcasts.refetch()
                    refetchOverview()
                }}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                overScrollMode="never"
                contentContainerStyle={[styles.content, { paddingBottom: listPaddingBottom }]}
            />

            <Sheet visible={optionsOpen} onClose={() => setOptionsOpen(false)} title={t('library-view')}>
                <View style={{ padding: 18, gap: 18 }}>
                    <View style={{ gap: 8 }}>
                        <AppText variant="label" tone="muted">
                            {t('library-sort')}
                        </AppText>
                        <SegmentedControl<LibrarySort>
                            value={sort}
                            onChange={(next) => setLibraryView({ sort: next })}
                            segments={LIBRARY_SORTS.map((value) => ({ value, label: t(SORT_LABEL[value]) }))}
                        />
                    </View>
                    <ListCard>
                        <ListRow
                            icon="text-outline"
                            title={t('library-show-titles')}
                            trailing={
                                <Switch
                                    accessibilityLabel={t('library-show-titles')}
                                    value={showTitles}
                                    onValueChange={(next) => setLibraryView({ showTitles: next })}
                                    trackColor={{ false: colors.input, true: colors.primary }}
                                    thumbColor={colors.card}
                                    ios_backgroundColor={colors.input}
                                />
                            }
                        />
                    </ListCard>
                </View>
            </Sheet>
        </Screen>
    )
}

const styles = StyleSheet.create({
    content: { paddingHorizontal: SCREEN_PADDING, paddingTop: 16, gap: GAP + 4 },
    header: { gap: 16 },
    title: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
