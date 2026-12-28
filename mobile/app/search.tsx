import { keepPreviousData } from '@tanstack/react-query'
import { router } from 'expo-router'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { ListCard } from '@/components/ui/Card'
import { Cover } from '@/components/ui/Cover'
import { EmptyState, Notice } from '@/components/ui/Feedback'
import { Screen, ScreenHeader, SectionHeader } from '@/components/ui/Screen'
import { TextField } from '@/components/ui/TextField'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { usePlayFound } from '@/hooks/usePlayFound'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { publishedDay } from '@/utils/episode'
import { formatTime } from '@/utils/progress'
import { matchesPodcast, snippetParts } from '@/utils/search'

type Episode = components['schemas']['PodcastEpisodeDto']

const DEBOUNCE_MS = 300
const MAX_PODCASTS = 4
const MAX_EPISODES = 20
const MAX_TRANSCRIPT_EPISODES = 8
const MAX_HITS_PER_EPISODE = 3

type ResultRowProps = {
    label: string
    title: string
    subtitle?: string
    covers: (string | null | undefined)[]
    onPress: () => void
}

const ResultRow = ({ label, title, subtitle, covers, onPress }: ResultRowProps) => {
    const { colors } = useTheme()
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onPress}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.accent }]}
        >
            <Cover sources={covers} style={[styles.cover, { backgroundColor: colors.muted }]} label={title} />
            <View style={styles.text}>
                <AppText variant="bodyStrong" style={{ fontSize: 14, lineHeight: 19 }} numberOfLines={2}>
                    {title}
                </AppText>
                {!!subtitle && (
                    <AppText variant="caption" style={{ fontSize: 12 }} numberOfLines={1}>
                        {subtitle}
                    </AppText>
                )}
            </View>
        </Pressable>
    )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <View>
        <SectionHeader title={title} />
        <ListCard>{children}</ListCard>
    </View>
)

/** Searches the subscriptions, the episodes and everything said in them at once, like the web's search. */
export default function SearchScreen() {
    const { t, i18n } = useTranslation()
    const { colors } = useTheme()
    const { isPlayerActive } = useAudioPlayerPadding()
    const playFound = usePlayFound()
    const [text, setText] = useState('')
    const typed = text.trim()
    const query = useDebouncedValue(typed, DEBOUNCE_MS)
    const enabled = query.length > 0 && typed.length > 0

    // The last results stay while the next ones load, so the list doesn't flicker.
    const options = { enabled, placeholderData: keepPreviousData }
    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled })
    const episodes = $api.useQuery(
        'get',
        '/api/v1/podcasts/{podcast}/query',
        { params: { path: { podcast: query } } },
        options,
    )
    const transcripts = $api.useQuery(
        'get',
        '/api/v1/transcripts/search',
        { params: { query: { q: query, page: 0 } } },
        options,
    )

    const foundPodcasts = enabled
        ? (podcasts.data ?? []).filter((podcast) => matchesPodcast(podcast, typed)).slice(0, MAX_PODCASTS)
        : []
    const foundEpisodes = enabled ? (episodes.data ?? []).slice(0, MAX_EPISODES) : []
    const foundInTranscripts = enabled ? (transcripts.data ?? []).slice(0, MAX_TRANSCRIPT_EPISODES) : []
    const isFetching = podcasts.isFetching || episodes.isFetching || transcripts.isFetching
    const failed = enabled && (episodes.isError || transcripts.isError)
    const nothingFound =
        enabled &&
        query === typed &&
        !isFetching &&
        !failed &&
        foundPodcasts.length + foundEpisodes.length + foundInTranscripts.length === 0

    const podcastOf = (episode: Episode) => podcasts.data?.find((podcast) => podcast.id === episode.podcast_id)
    const episodeRow = (episode: Episode) => (
        <ResultRow
            key={episode.id}
            label={`${t('play')} ${episode.name}`}
            title={episode.name}
            subtitle={[
                podcastOf(episode)?.name,
                publishedDay(episode.date_of_recording, i18n.language),
                episode.total_time > 0 ? formatTime(episode.total_time) : undefined,
            ]
                .filter(Boolean)
                .join(' · ')}
            covers={[episode.local_image_url, podcastOf(episode)?.image_url]}
            onPress={() => playFound(episode, podcastOf(episode))}
        />
    )

    return (
        <Screen>
            <ScreenHeader title={t('search')} />
            <View style={styles.field}>
                <TextField
                    icon="search"
                    placeholder={t('search-everything')}
                    value={text}
                    onChangeText={setText}
                    autoFocus
                    autoCorrect={false}
                    returnKeyType="search"
                    trailing={
                        isFetching ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                        ) : text ? (
                            <IconButton
                                icon="close"
                                variant="ghost"
                                size={32}
                                accessibilityLabel={t('search-clear')}
                                onPress={() => setText('')}
                            />
                        ) : undefined
                    }
                />
            </View>
            <ScrollView
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={[styles.content, { paddingBottom: isPlayerActive ? 110 : 32 }]}
            >
                {!typed && (
                    <AppText variant="caption" align="center" style={{ paddingVertical: 24 }}>
                        {t('search-hint')}
                    </AppText>
                )}
                {failed && <Notice tone="destructive" message={t('search-failed')} />}
                {nothingFound && <EmptyState icon="search" title={t('search-nothing', { query })} />}

                {foundPodcasts.length > 0 && (
                    <Section title={t('search-section-podcasts')}>
                        {foundPodcasts.map((podcast) => (
                            <ResultRow
                                key={podcast.id}
                                label={podcast.name}
                                title={podcast.name}
                                subtitle={podcast.author ?? undefined}
                                covers={[podcast.image_url]}
                                onPress={() =>
                                    router.push({ pathname: '/podcasts/[id]/details', params: { id: podcast.id } })
                                }
                            />
                        ))}
                    </Section>
                )}

                {foundInTranscripts.length > 0 && (
                    <Section title={t('search-section-transcripts')}>
                        {foundInTranscripts.map(({ episodeId, episode, hits }) => (
                            <View key={episodeId}>
                                {episodeRow(episode)}
                                {hits.slice(0, MAX_HITS_PER_EPISODE).map(({ transcriptId, startMs, snippet }) => (
                                    <Pressable
                                        key={`${transcriptId}-${startMs}-${snippet}`}
                                        accessibilityRole="button"
                                        accessibilityLabel={
                                            startMs == null
                                                ? t('play')
                                                : t('search-play-at', { time: formatTime(startMs / 1000) })
                                        }
                                        onPress={() =>
                                            playFound(
                                                episode,
                                                podcastOf(episode),
                                                startMs == null ? undefined : startMs / 1000,
                                            )
                                        }
                                        style={({ pressed }) => [
                                            styles.hit,
                                            pressed && { backgroundColor: colors.accent },
                                        ]}
                                    >
                                        {startMs != null && (
                                            <AppText variant="captionStrong" tone="primary" style={styles.time}>
                                                {formatTime(startMs / 1000)}
                                            </AppText>
                                        )}
                                        <AppText variant="caption" style={{ flex: 1 }} numberOfLines={2}>
                                            {snippetParts(snippet).map((part, index) => (
                                                <AppText
                                                    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never move
                                                    key={index}
                                                    variant={part.match ? 'captionStrong' : 'caption'}
                                                    tone={part.match ? 'default' : 'muted'}
                                                >
                                                    {part.text}
                                                </AppText>
                                            ))}
                                        </AppText>
                                    </Pressable>
                                ))}
                            </View>
                        ))}
                    </Section>
                )}

                {foundEpisodes.length > 0 && (
                    <Section title={t('search-section-episodes')}>{foundEpisodes.map(episodeRow)}</Section>
                )}
            </ScrollView>
        </Screen>
    )
}

const styles = StyleSheet.create({
    field: { paddingHorizontal: SCREEN_PADDING, paddingTop: 4, paddingBottom: 12 },
    content: { paddingHorizontal: SCREEN_PADDING, gap: 26 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
    cover: { width: 44, height: 44, borderRadius: radius.md },
    text: { flex: 1, minWidth: 0, gap: 2 },
    hit: { flexDirection: 'row', gap: 10, paddingLeft: 70, paddingRight: 14, paddingVertical: 8 },
    time: { minWidth: 44, fontVariant: ['tabular-nums'] },
})
