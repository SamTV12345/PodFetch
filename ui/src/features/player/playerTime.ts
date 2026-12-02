/** Playback speeds the speed button cycles through. */
export const SPEED_STEPS = [0.5, 1, 1.1, 1.25, 1.5, 2, 2.5, 3]

/** The next speed step, wrapping around to the slowest after the fastest. */
export const nextSpeed = (speed: number) => SPEED_STEPS[(SPEED_STEPS.indexOf(speed) + 1) % SPEED_STEPS.length] ?? 1

/** "04:05", or "01:04:05" from an hour on. */
export const formatPlaybackTime = (seconds: number | undefined) => {
    const total = Math.max(0, Math.round(seconds ?? 0))
    const pad = (value: number) => String(value).padStart(2, '0')
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor(total / 60) % 60
    const rest = `${pad(minutes)}:${pad(total % 60)}`
    return hours > 0 ? `${pad(hours)}:${rest}` : rest
}

/** A duration the media element knows, or the fallback (e.g. the episode's length from the feed). */
export const knownDuration = (duration: number, fallback: number) =>
    Number.isFinite(duration) && duration > 0 ? duration : Math.max(fallback, 0)

/** Keeps a seek target inside the episode; an unknown duration only bounds it below. */
export const clampPosition = (seconds: number, duration: number) =>
    Math.max(0, duration > 0 ? Math.min(duration, seconds) : seconds)

/** Where a pointer sits on a horizontal bar, from 0 to 100. */
export const pointerPercentage = (clientX: number, bar: Pick<DOMRect, 'left' | 'width'>) =>
    bar.width > 0 ? Math.max(0, Math.min(100, ((clientX - bar.left) / bar.width) * 100)) : 0
