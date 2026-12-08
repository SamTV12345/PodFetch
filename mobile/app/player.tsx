import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import Slider from '@react-native-community/slider'
import { type AudioPlayer, type AudioStatus, useAudioPlayerStatus } from 'expo-audio'
import { router } from 'expo-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native'
import WebView from 'react-native-webview'
import { CastBottomSheet } from '@/components/CastBottomSheet'
import { CastingPill } from '@/components/CastingPill'
import { DownloadButton, DownloadStatusIcon } from '@/components/DownloadButton'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { ListCard, ListRow } from '@/components/ui/Card'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { Sheet } from '@/components/ui/Sheet'
import { radius, SCREEN_PADDING, type ThemeColors } from '@/constants/theme'
import { usePlayerControls } from '@/hooks/usePlayerControls'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { formatTime } from '@/utils/progress'

const SKIP_BACK = 15
const SKIP_FORWARD = 30

/** The show notes as HTML in the theme's colors and fonts. */
const descriptionHtml = (body: string, colors: ThemeColors) => `
<html lang="en">
    <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
            body {
                color: ${colors.mutedForeground};
                font-size: 14px;
                line-height: 22px;
                background-color: ${colors.popover};
                margin: 0;
                padding: 0;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            a { color: ${colors.foreground}; text-decoration: underline; }
            img { max-width: 100%; height: auto; border-radius: 8px; }
        </style>
    </head>
    <body>${body}</body>
</html>`

/** A ±seconds button around the play button, like the web's PlayerTimeControls. */
const SkipButton = ({
    label,
    seconds,
    direction,
    onPress,
}: {
    label: string
    seconds: number
    direction: 'back' | 'forward'
    onPress: () => void
}) => {
    const { colors } = useTheme()
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onPress}
            hitSlop={8}
            style={({ pressed }) => [styles.skip, pressed && { transform: [{ scale: 0.94 }] }]}
        >
            <Ionicons
                name={direction === 'back' ? 'play-back-outline' : 'play-forward-outline'}
                size={24}
                color={colors.foreground}
            />
            <AppText variant="captionStrong" tone="muted">
                {direction === 'back' ? '−' : '+'}
                {seconds}
            </AppText>
        </Pressable>
    )
}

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
    const audioPlayer = useStore((state) => state.audioPlayer)
    const {
        episodeRecord: selectedPodcastEpisode,
        isCasting,
        isPlaying,
        remotePosition,
        togglePlay,
        sendCommand,
    } = usePlayerControls()

    const [isOptionsVisible, setIsOptionsVisible] = useState(false)
    const [isCastSheetVisible, setIsCastSheetVisible] = useState(false)
    const [isSeeking, setIsSeeking] = useState(false)
    const [seekValue, setSeekValue] = useState(0)

    const remoteDuration = selectedPodcastEpisode?.podcastEpisode.total_time || 0
    const effectiveDuration = isCasting ? remoteDuration : status?.duration || 0
    const effectiveCurrent = isCasting ? remotePosition : status?.currentTime || 0
    const shownCurrent = isSeeking ? seekValue : effectiveCurrent

    const isShortScreen = screenHeight < 700
    const coverSize = Math.min(screenWidth - SCREEN_PADDING * 2, isShortScreen ? 260 : 360)

    const handleSeekStart = useCallback(() => {
        setIsSeeking(true)
        setSeekValue(effectiveCurrent)
    }, [effectiveCurrent])

    const handleSeekComplete = useCallback(
        (value: number) => {
            if (isCasting) {
                sendCommand({ cmd: 'seek', position_secs: value })
            } else if (audioPlayer) {
                audioPlayer.seekTo(value)
            }
            setIsSeeking(false)
        },
        [audioPlayer, isCasting, sendCommand],
    )

    const handleShare = useCallback(async () => {
        if (selectedPodcastEpisode) {
            try {
                await Share.share({
                    message: t('share-podcast', {
                        podcast: selectedPodcastEpisode.podcastEpisode.name,
                        url: selectedPodcastEpisode.podcastEpisode.url,
                    }),
                })
            } catch (error) {
                console.error('Error sharing:', error)
            }
        }
        setIsOptionsVisible(false)
    }, [selectedPodcastEpisode, t])

    const seekBy = (delta: number) => {
        if (isCasting) {
            const upper = effectiveDuration || effectiveCurrent + Math.max(delta, 0)
            sendCommand({ cmd: 'seek', position_secs: Math.min(upper, Math.max(0, effectiveCurrent + delta)) })
            return
        }
        if (audioPlayer && status) {
            audioPlayer.seekTo(Math.min(status.duration, Math.max(0, status.currentTime + delta)))
        }
    }

    if (!selectedPodcastEpisode) {
        return (
            <Screen>
                <ScreenHeader leading="close" />
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <AppText tone="muted">{t('no-episode-selected')}</AppText>
                </View>
            </Screen>
        )
    }

    const episode = selectedPodcastEpisode.podcastEpisode
    const podcastName = selectedPodcastEpisode.podcast?.name || ''

    return (
        <Screen edges={['top', 'bottom']}>
            <ScreenHeader
                leading="close"
                eyebrow={t('now-playing')}
                title={podcastName}
                trailing={
                    <>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('cast-to')}
                            onPress={() => setIsCastSheetVisible(true)}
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
                            onPress={() => setIsOptionsVisible(true)}
                        />
                    </>
                }
            />

            <CastingPill />

            <View style={styles.body}>
                <View style={styles.coverWrap}>
                    <Image
                        source={{ uri: episode.local_image_url }}
                        style={{
                            width: coverSize,
                            height: coverSize,
                            borderRadius: radius.xxl,
                            backgroundColor: colors.muted,
                        }}
                    />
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
                    <AppText tone="muted" numberOfLines={1}>
                        {podcastName}
                    </AppText>
                </View>

                <View>
                    <Slider
                        style={{ width: '100%', height: 36, marginHorizontal: -6 }}
                        minimumValue={0}
                        maximumValue={effectiveDuration || 1}
                        value={shownCurrent}
                        onSlidingStart={handleSeekStart}
                        onValueChange={setSeekValue}
                        onSlidingComplete={handleSeekComplete}
                        minimumTrackTintColor={colors.primary}
                        maximumTrackTintColor={colors.input}
                        thumbTintColor={colors.primary}
                    />
                    <View style={styles.times}>
                        <AppText variant="caption" style={styles.tabular}>
                            {formatTime(shownCurrent)}
                        </AppText>
                        <AppText variant="caption" style={styles.tabular}>
                            −{formatTime(effectiveDuration - shownCurrent)}
                        </AppText>
                    </View>
                </View>

                <View style={styles.controls}>
                    <SkipButton
                        label={t('skip-back', { seconds: SKIP_BACK })}
                        seconds={SKIP_BACK}
                        direction="back"
                        onPress={() => seekBy(-SKIP_BACK)}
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
                        onPress={() => seekBy(SKIP_FORWARD)}
                    />
                </View>
            </View>

            {/* Options */}
            <Sheet
                visible={isOptionsVisible}
                onClose={() => setIsOptionsVisible(false)}
                maxHeight="90%"
                header={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <Image
                            source={{ uri: episode.local_image_url }}
                            style={{ width: 44, height: 44, borderRadius: radius.md }}
                        />
                        <View style={{ flex: 1 }}>
                            <AppText variant="bodyStrong" numberOfLines={1}>
                                {episode.name}
                            </AppText>
                            <AppText variant="caption" numberOfLines={1}>
                                {podcastName}
                            </AppText>
                        </View>
                    </View>
                }
            >
                <ScrollView contentContainerStyle={{ padding: 18, gap: 18 }}>
                    <ListCard>
                        {selectedPodcastEpisode.podcast?.id !== undefined && (
                            <ListRow
                                icon="arrow-down-circle-outline"
                                title={t('download')}
                                trailing={
                                    <DownloadButton
                                        episode={episode}
                                        podcast={selectedPodcastEpisode.podcast}
                                        size={22}
                                        showProgress={true}
                                    />
                                }
                            />
                        )}
                        <ListRow icon="share-outline" title={t('share')} onPress={handleShare} chevron={false} />
                        <ListRow
                            icon="albums-outline"
                            title={t('go-to-podcast')}
                            onPress={() => {
                                setIsOptionsVisible(false)
                                router.back()
                                router.push({
                                    pathname: '/podcasts/[id]/details',
                                    params: { id: episode.podcast_id },
                                })
                            }}
                        />
                        <ListRow
                            icon="information-circle-outline"
                            title={t('episode-info')}
                            subtitle={`${t('duration')}: ${formatTime(episode.total_time)} · ${t('published')}: ${new Date(episode.date_of_recording).toLocaleDateString()}`}
                        />
                    </ListCard>

                    <View style={{ gap: 10 }}>
                        <AppText variant="heading">{t('description')}</AppText>
                        <View style={{ height: 240 }}>
                            <WebView
                                originWhitelist={['*']}
                                style={{ backgroundColor: 'transparent' }}
                                source={{ html: descriptionHtml(episode.description || t('no-description'), colors) }}
                                scrollEnabled={true}
                                nestedScrollEnabled={true}
                            />
                        </View>
                    </View>
                </ScrollView>
            </Sheet>

            <CastBottomSheet visible={isCastSheetVisible} onClose={() => setIsCastSheetVisible(false)} />
        </Screen>
    )
}

const styles = StyleSheet.create({
    headerIcon: {
        width: 40,
        height: 40,
        borderRadius: radius.lg,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    body: {
        flex: 1,
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: 16,
        gap: 18,
        justifyContent: 'flex-end',
    },
    coverWrap: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    times: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: -2,
    },
    tabular: {
        fontVariant: ['tabular-nums'],
    },
    controls: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 36,
        paddingVertical: 8,
    },
    skip: {
        width: 56,
        height: 56,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1,
    },
    play: {
        width: 72,
        height: 72,
        borderRadius: 36,
        alignItems: 'center',
        justifyContent: 'center',
    },
})
