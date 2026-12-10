import { useVideoPlayer, type VideoPlayer, VideoView } from 'expo-video'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { StyleProp, ViewStyle } from 'react-native'
import { usePlaybackUrl } from '@/hooks/usePlaybackUrl'

/** How far the picture may drift from the sound before it jumps back in step. */
const MAX_DRIFT_SECONDS = 1.5

/** Puts the picture where the sound is, when it drifted too far. */
const keepInStep = (video: VideoPlayer, position: number) => {
    if (Math.abs(video.currentTime - position) > MAX_DRIFT_SECONDS) {
        video.currentTime = position
    }
}

type EpisodeVideoProps = {
    /** Where the sound is, in seconds. */
    position: number
    playing: boolean
    style?: StyleProp<ViewStyle>
}

/**
 * The picture of a video episode. The sound stays with the app's audio
 * player (lock screen, background, casting keep working); this muted video
 * follows it while the full player shows.
 */
export const EpisodeVideo = ({ position, playing, style }: EpisodeVideoProps) => {
    const { t } = useTranslation()
    const url = usePlaybackUrl()
    const player = useVideoPlayer(url || null, (video) => {
        video.muted = true
        video.loop = false
        video.currentTime = position
    })

    useEffect(() => {
        if (playing) player.play()
        else player.pause()
    }, [player, playing])

    useEffect(() => keepInStep(player, position), [player, position])

    return (
        <VideoView
            testID="episode-video"
            accessibilityLabel={t('video')}
            player={player}
            style={style}
            contentFit="contain"
            nativeControls={false}
        />
    )
}
