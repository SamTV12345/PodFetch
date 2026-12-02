import { useEffect, useEffectEvent } from 'react'
import { SKIPPED_TIME } from './constants'
import type { PlayerControls } from './usePlayerControls'

type NowPlaying = { title: string; artist: string; artwork: string }

/**
 * Lets the operating system (lock screen, headphone buttons, media keys)
 * show what plays and control it.
 */
export const useMediaSession = (controls: PlayerControls, nowPlaying: NowPlaying) => {
    const supported = typeof navigator !== 'undefined' && 'mediaSession' in navigator
    const { title, artist, artwork } = nowPlaying

    useEffect(() => {
        if (!supported) return
        navigator.mediaSession.metadata = new MediaMetadata({
            title,
            artist,
            album: 'PodFetch',
            artwork: [{ src: artwork, sizes: '512x512', type: 'image/jpeg' }],
        })
    }, [supported, title, artist, artwork])

    useEffect(() => {
        if (!supported) return
        navigator.mediaSession.playbackState = controls.isPlaying ? 'playing' : 'paused'
    }, [supported, controls.isPlaying])

    // Registered once; effect events always reach the current controls.
    const handle = useEffectEvent((action: MediaSessionAction, details: MediaSessionActionDetails) => {
        switch (action) {
            case 'play':
                return controls.play()
            case 'pause':
            case 'stop':
                return controls.pause()
            case 'seekbackward':
                return controls.seekBy(-(details.seekOffset ?? SKIPPED_TIME))
            case 'seekforward':
                return controls.seekBy(details.seekOffset ?? SKIPPED_TIME)
            case 'seekto':
                if (details.seekTime != null && Number.isFinite(details.seekTime)) {
                    controls.seekTo(details.seekTime)
                }
                return
            case 'previoustrack':
                return controls.playPrevious()
            case 'nexttrack':
                return controls.playNext()
        }
    })

    useEffect(() => {
        if (!supported) return
        const actions: MediaSessionAction[] = [
            'play',
            'pause',
            'stop',
            'seekbackward',
            'seekforward',
            'seekto',
            'previoustrack',
            'nexttrack',
        ]
        for (const action of actions) {
            navigator.mediaSession.setActionHandler(action, (details) => handle(action, details))
        }
        return () => {
            for (const action of actions) {
                navigator.mediaSession.setActionHandler(action, null)
            }
        }
    }, [supported])
}
