import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SkipNotice } from '@/components/player/SkipNotice'
import { AppText } from '@/components/ui/AppText'
import { Cover } from '@/components/ui/Cover'
import { radius, type Theme } from '@/constants/theme'
import { usePlayerControls } from '@/hooks/usePlayerControls'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'

/** Height of the mini player card, for the padding of the content behind it. */
export const AUDIO_PLAYER_HEIGHT = 58

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        card: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 8,
            paddingRight: 10,
            height: AUDIO_PLAYER_HEIGHT,
            borderRadius: radius.xl,
            // Inverted like the web's mini player: ink on paper, paper on night.
            backgroundColor: colors.foreground,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.18,
            shadowRadius: 18,
            elevation: 10,
        },
        cover: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.muted },
        text: { flex: 1, minWidth: 0, gap: 6 },
        track: { height: 2, borderRadius: 1, backgroundColor: 'rgba(127,127,127,0.35)' },
        fill: { height: 2, borderRadius: 1, backgroundColor: colors.primary },
        notice: { position: 'absolute', left: 0, right: 0, bottom: AUDIO_PLAYER_HEIGHT + 8 },
        play: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
    })

/** The compact card of the playing episode; tapping it opens the full player. */
export const MiniPlayer = () => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const { episodeRecord, isCasting, isPlaying, percent, togglePlay } = usePlayerControls()

    if (!episodeRecord) return null
    const onCard = colors.background

    return (
        <View>
            {/* Above the card, so it never changes the space the player takes. */}
            <View pointerEvents="box-none" style={styles.notice}>
                <SkipNotice />
            </View>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('now-playing')}
                onPress={() => router.push('/player')}
                style={({ pressed }) => [styles.card, pressed && { opacity: 0.95 }]}
            >
                <Cover
                    sources={[episodeRecord.podcastEpisode.local_image_url, episodeRecord.podcast?.image_url]}
                    style={styles.cover}
                />
                <View style={styles.text}>
                    <AppText
                        variant="bodyStrong"
                        style={{ color: onCard, fontSize: 13, lineHeight: 17 }}
                        numberOfLines={1}
                    >
                        {episodeRecord.podcastEpisode.name}
                    </AppText>
                    <View style={styles.track}>
                        <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, percent))}%` }]} />
                    </View>
                </View>
                {isCasting && <MaterialCommunityIcons name="cast-connected" size={18} color={colors.primary} />}
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t(isPlaying ? 'pause' : 'play')}
                    onPress={(e) => {
                        e.stopPropagation()
                        togglePlay()
                    }}
                    hitSlop={6}
                    style={styles.play}
                >
                    <Ionicons
                        name={isPlaying ? 'pause' : 'play'}
                        size={22}
                        color={onCard}
                        style={!isPlaying && { marginLeft: 2 }}
                    />
                </Pressable>
            </Pressable>
        </View>
    )
}

/** The mini player floating over screens outside the tabs (podcast and episode pages). */
export const AudioPlayer = () => {
    const insets = useSafeAreaInsets()
    return (
        <View
            pointerEvents="box-none"
            style={{ position: 'absolute', left: 8, right: 8, bottom: Math.max(insets.bottom, 8) + 4 }}
        >
            <MiniPlayer />
        </View>
    )
}
