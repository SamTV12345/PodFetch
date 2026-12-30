import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import { type AudioPlayer, type AudioStatus, useAudioPlayerStatus } from 'expo-audio'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { CastBottomSheet } from '@/components/CastBottomSheet'
import { CastingPill } from '@/components/CastingPill'
import { DownloadStatusIcon } from '@/components/DownloadButton'
import { BookmarksSheet } from '@/components/player/BookmarksSheet'
import { EpisodeContentsSheet } from '@/components/player/EpisodeContentsSheet'
import { EpisodeVideo } from '@/components/player/EpisodeVideo'
import { PlaybackOptions } from '@/components/player/PlaybackOptions'
import { PlayerOptionsSheet } from '@/components/player/PlayerOptionsSheet'
import { SeekBar } from '@/components/player/SeekBar'
import { SkipButton } from '@/components/player/SkipButton'
import { SkipNotice } from '@/components/player/SkipNotice'
import { UpNext } from '@/components/player/UpNext'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { Cover } from '@/components/ui/Cover'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useEpisodeContents } from '@/hooks/useEpisodeContents'
import { usePlayerControls, useSeek } from '@/hooks/usePlayerControls'
import { usePlayingSkipSegments } from '@/hooks/useSkipSegments'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { chapterIndexAt } from '@/utils/episodeContents'
import { openPodcastFromPlayer } from '@/utils/openPodcast'
import { segmentRanges } from '@/utils/skipSegments'

const SKIP_BACK = 15
const SKIP_FORWARD = 30

/**
 * expo-audio's status hook needs a player, and hooks can't be called conditionally:
 * this wrapper is only mounted while there is one.
 */
const WithLocalStatus = ({ player }: { player: AudioPlayer }) => <PlayerView status={useAudioPlayerStatus(player)} />

export default function PlayerScreen() {
    const audioPlayer = useStore((state) => state.audioPlayer)
    return audioPlayer ? <WithLocalStatus player={audioPlayer} /> : <PlayerView status={null} />
}

/** The full player; `status` is the local player's, null while casting or before it is loaded. */
const PlayerView = ({ status }: { status: AudioStatus | null }) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const { width: screenWidth, height: screenHeight } = useWindowDimensions()
    const { episodeRecord, isCasting, isPlaying, togglePlay } = usePlayerControls()
    const skipSegments = usePlayingSkipSegments()
    const { current, duration, seekTo, skip } = useSeek(status)
    const [sheet, setSheet] = useState<'options' | 'cast' | 'contents' | 'bookmarks' | null>(null)
    const { chapters, hasTranscript } = useEpisodeContents(episodeRecord?.podcastEpisode.id)
    const chapter = chapters[chapterIndexAt(chapters, current)]
    // Bookmarks are kept on the server.
    const offline = useStore((state) => state.offlineMode)

    if (!episodeRecord) {
        return (
            <Screen>
                <ScreenHeader leading="close" />
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <AppText tone="muted">{t('no-episode-selected')}</AppText>
                </View>
            </Screen>
        )
    }

    const episode = episodeRecord.podcastEpisode
    const podcastName = episodeRecord.podcast?.name || ''
    const podcastLink = podcastName
        ? { label: `${t('go-to-podcast')}: ${podcastName}`, onPress: () => openPodcastFromPlayer(episode.podcast_id) }
        : undefined
    const isShortScreen = screenHeight < 700
    const coverSize = Math.min(screenWidth - SCREEN_PADDING * 2, isShortScreen ? 260 : 360)

    return (
        <Screen edges={['top', 'bottom']}>
            <ScreenHeader
                leading="close"
                eyebrow={t('now-playing')}
                title={podcastName}
                titleLink={podcastLink}
                trailing={
                    <>
                        {(chapters.length > 0 || hasTranscript) && (
                            <IconButton
                                icon="list"
                                accessibilityLabel={t('chapters-and-transcript')}
                                onPress={() => setSheet('contents')}
                            />
                        )}
                        {!offline && (
                            <IconButton
                                icon="bookmark-outline"
                                accessibilityLabel={t('bookmarks')}
                                onPress={() => setSheet('bookmarks')}
                            />
                        )}
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('cast-to')}
                            onPress={() => setSheet('cast')}
                            hitSlop={8}
                            style={[styles.headerIcon, { borderColor: colors.input, backgroundColor: colors.card }]}
                        >
                            <MaterialCommunityIcons
                                name={isCasting ? 'cast-connected' : 'cast'}
                                size={19}
                                color={isCasting ? colors.primary : colors.foreground}
                            />
                        </Pressable>
                        <IconButton
                            icon="ellipsis-horizontal"
                            accessibilityLabel={t('more')}
                            onPress={() => setSheet('options')}
                        />
                    </>
                }
            />

            <CastingPill />

            <View style={styles.body}>
                <View style={styles.coverWrap}>
                    {/* A video episode shows its picture where the cover would be (not while casting). */}
                    {episode.is_video && !isCasting ? (
                        <EpisodeVideo
                            position={current}
                            playing={isPlaying}
                            style={{
                                width: coverSize,
                                height: (coverSize * 9) / 16,
                                borderRadius: radius.xxl,
                                overflow: 'hidden',
                                backgroundColor: '#000',
                            }}
                        />
                    ) : (
                        <Cover
                            sources={[episode.local_image_url, episodeRecord?.podcast?.image_url]}
                            style={{
                                width: coverSize,
                                height: coverSize,
                                borderRadius: radius.xxl,
                                backgroundColor: colors.muted,
                            }}
                        />
                    )}
                </View>

                <View style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                        <AppText
                            variant="title"
                            style={{ flex: 1, fontSize: isShortScreen ? 20 : 23, lineHeight: isShortScreen ? 26 : 29 }}
                            numberOfLines={2}
                        >
                            {episode.name}
                        </AppText>
                        <DownloadStatusIcon episodeId={episode.episode_id} size={18} />
                    </View>
                    <Pressable
                        accessibilityRole={podcastLink ? 'link' : undefined}
                        accessibilityLabel={
                            podcastLink && [podcastLink.label, chapter?.title].filter(Boolean).join(' · ')
                        }
                        disabled={!podcastLink}
                        onPress={podcastLink?.onPress}
                        hitSlop={8}
                        style={({ pressed }) => pressed && { opacity: 0.6 }}
                    >
                        <AppText tone="muted" numberOfLines={1}>
                            {[podcastName, chapter?.title].filter(Boolean).join(' · ')}
                        </AppText>
                    </Pressable>
                </View>

                <View>
                    {/* Over the title, so the controls don't move when it shows. */}
                    <View pointerEvents="box-none" style={styles.skipNotice}>
                        <SkipNotice />
                    </View>
                    <SeekBar
                        current={current}
                        duration={duration}
                        onSeek={seekTo}
                        skipped={isCasting ? [] : segmentRanges(skipSegments, duration)}
                    />
                </View>

                <View style={styles.controls}>
                    <SkipButton
                        label={t('skip-back', { seconds: SKIP_BACK })}
                        seconds={SKIP_BACK}
                        direction="back"
                        onPress={() => skip(-SKIP_BACK)}
                    />
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t(isPlaying ? 'pause' : 'play')}
                        onPress={togglePlay}
                        style={({ pressed }) => [
                            styles.play,
                            { backgroundColor: colors.foreground },
                            pressed && { transform: [{ scale: 0.96 }] },
                        ]}
                    >
                        <Ionicons
                            name={isPlaying ? 'pause' : 'play'}
                            size={30}
                            color={colors.background}
                            style={!isPlaying && { marginLeft: 3 }}
                        />
                    </Pressable>
                    <SkipButton
                        label={t('skip-forward', { seconds: SKIP_FORWARD })}
                        seconds={SKIP_FORWARD}
                        direction="forward"
                        onPress={() => skip(SKIP_FORWARD)}
                    />
                </View>

                {/* Both belong to the phone's player. */}
                {!isCasting && <PlaybackOptions />}
                {/* The queue is the phone's: a cast device plays one episode. */}
                {!isCasting && <UpNext />}
            </View>

            <PlayerOptionsSheet
                visible={sheet === 'options'}
                onClose={() => setSheet(null)}
                episode={episode}
                podcast={episodeRecord.podcast}
            />
            <EpisodeContentsSheet
                visible={sheet === 'contents'}
                onClose={() => setSheet(null)}
                episodeId={episode.id}
                chapters={chapters}
                hasTranscript={hasTranscript}
                position={current}
                onSeek={seekTo}
            />
            <BookmarksSheet
                visible={sheet === 'bookmarks'}
                onClose={() => setSheet(null)}
                episodeId={episode.id}
                position={current}
                onSeek={seekTo}
            />
            <CastBottomSheet visible={sheet === 'cast'} onClose={() => setSheet(null)} />
        </Screen>
    )
}

const styles = StyleSheet.create({
    skipNotice: { position: 'absolute', left: 0, right: 0, bottom: '100%', marginBottom: 8, zIndex: 1 },
    headerIcon: {
        width: 40,
        height: 40,
        borderRadius: radius.lg,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    body: { flex: 1, paddingHorizontal: SCREEN_PADDING, paddingBottom: 16, gap: 18, justifyContent: 'flex-end' },
    coverWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 36, paddingVertical: 8 },
    play: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
})
