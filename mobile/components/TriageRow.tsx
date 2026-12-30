import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { IconButton, type IconName } from '@/components/ui/Button'
import { Cover } from '@/components/ui/Cover'
import { ProgressBar } from '@/components/ui/Feedback'
import { radius } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { publishedDay } from '@/utils/episode'
import { listenedFraction } from '@/utils/progress'

export type TriageAction = { icon: IconName; label: string; onPress: () => void }

type TriageRowProps = {
    item: components['schemas']['PodcastEpisodeWithHistory']
    podcast?: components['schemas']['PodcastDto']
    /** At the start of the row, e.g. the grip to move it. */
    leading?: ReactNode
    /** Plays the episode; by default only this one. */
    onPlay?: () => void
    actions: TriageAction[]
    disabled?: boolean
}

/** One episode in the inbox or on the waiting list: tap to play, buttons to decide. */
export const TriageRow = ({ item, podcast, leading, onPlay, actions, disabled }: TriageRowProps) => {
    const { t, i18n } = useTranslation()
    const { colors } = useTheme()
    const playEpisode = useStore((state) => state.playEpisode)
    const episode = item.podcastEpisode
    const played = listenedFraction(item.podcastHistoryItem, episode.total_time)
    const minutes = Math.round(episode.total_time / 60)
    const meta = [
        podcast?.name,
        publishedDay(episode.date_of_recording, i18n.language),
        minutes > 0 ? t('minutes-short', { minutes }) : undefined,
    ]

    return (
        <View style={[styles.row, !!leading && { paddingLeft: 0 }]}>
            {leading}
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('play')} ${episode.name}`}
                onPress={onPlay ?? (() => playEpisode(episode, podcast, item.podcastHistoryItem))}
                style={({ pressed }) => [styles.episode, pressed && { opacity: 0.7 }]}
            >
                <Cover
                    sources={[episode.local_image_url, podcast?.image_url]}
                    style={[styles.cover, { backgroundColor: colors.muted }]}
                    label={podcast?.name}
                />
                <View style={styles.text}>
                    <AppText variant="bodyStrong" style={{ fontSize: 14, lineHeight: 19 }} numberOfLines={2}>
                        {episode.name}
                    </AppText>
                    <AppText variant="caption" style={{ fontSize: 12 }} numberOfLines={1}>
                        {meta.filter(Boolean).join(' · ')}
                    </AppText>
                    {played > 0 && <ProgressBar percent={played * 100} style={{ width: 140, maxWidth: '100%' }} />}
                </View>
            </Pressable>
            {actions.map((action) => (
                <IconButton
                    key={action.label}
                    icon={action.icon}
                    variant="ghost"
                    size={40}
                    accessibilityLabel={action.label}
                    disabled={disabled}
                    onPress={action.onPress}
                />
            ))}
        </View>
    )
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 14, paddingRight: 6, paddingVertical: 12 },
    episode: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
    cover: { width: 48, height: 48, borderRadius: radius.md },
    text: { flex: 1, minWidth: 0, gap: 3 },
})
