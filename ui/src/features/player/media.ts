export const MEDIA_ELEMENT_ID = 'audio-player'

/**
 * The one element everything plays through. It lives outside React's tree
 * (see PlayerProvider), so moving it between the hidden parking slot and the
 * detailed player's video slot never interrupts playback.
 */
export const createMediaElement = () => {
    const media = document.createElement('video')
    media.id = MEDIA_ELEMENT_ID
    media.crossOrigin = 'anonymous'
    media.playsInline = true
    media.controls = false
    return media
}

export const isVideoUrl = (url?: string | null): boolean => {
    if (!url) return false
    const cleanPath = url.split('?')[0] || ''
    const ext = cleanPath.split('.').pop()?.toLowerCase() || ''
    return ['mp4', 'm4v', 'mov', 'webm'].includes(ext)
}

const retryAfter = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Loads `url` and plays it from `position` seconds. */
export const loadAndPlay = async (media: HTMLMediaElement, url: string, position: number) => {
    const start = Number.isFinite(position) && position > 0 ? position : 0
    let positioned = false
    const applyPosition = () => {
        if (positioned) {
            return
        }
        positioned = true
        try {
            media.currentTime = Math.min(start, Number.isFinite(media.duration) ? media.duration : start)
        } catch {
            media.currentTime = 0
        }
    }

    media.pause()
    media.src = url
    media.load()

    if (media.readyState >= HTMLMediaElement.HAVE_METADATA) {
        applyPosition()
    } else {
        media.addEventListener('loadedmetadata', applyPosition, { once: true })
        media.addEventListener('canplay', applyPosition, { once: true })
        // Some streams report neither in time.
        setTimeout(applyPosition, 1200)
    }

    // play() right away keeps the user gesture that started playback; browsers
    // may still refuse once while the media loads, so retry before giving up
    // (the play button remains).
    for (const delay of [0, 150]) {
        if (delay) await retryAfter(delay)
        try {
            await media.play()
            return
        } catch {
            // retried below
        }
    }
    media.muted = false
    if (media.volume <= 0) {
        media.volume = 1
    }
    await media.play().catch(() => {})
}
