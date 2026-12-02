/**
 * Volume above 100 %: the media element stops at 1.0, so louder goes through
 * a WebAudio gain node behind it.
 *
 * `createMediaElementSource` works once per element and from then on all its
 * sound runs through the graph, so each element gets one amplifier, created
 * only when a volume above 100 % is first needed. Below that, playback never
 * touches WebAudio. (Sources from other servers are fine: the element loads
 * with crossOrigin="anonymous", so it plays only what WebAudio may use.)
 */
type Amplifier = { context: AudioContext; gain: GainNode }

const amplifiers = new WeakMap<HTMLMediaElement, Amplifier>()

const createAmplifier = (media: HTMLMediaElement): Amplifier | undefined => {
    if (typeof AudioContext === 'undefined') {
        return undefined
    }
    try {
        const context = new AudioContext()
        const gain = context.createGain()
        context.createMediaElementSource(media).connect(gain).connect(context.destination)
        const amplifier = { context, gain }
        amplifiers.set(media, amplifier)
        return amplifier
    } catch (error) {
        console.warn('Volume above 100 % is not available:', error)
        return undefined
    }
}

/** The element's own volume (0-1) and the gain on top of it for a volume in percent. */
export const splitVolume = (volumePercent: number) => {
    const volume = Math.max(0, volumePercent) / 100
    return { elementVolume: Math.min(1, volume), gain: Math.max(1, volume) }
}

/** Applies a volume in percent (0-300) to the element, amplifying beyond 100 %. */
export const applyVolume = (media: HTMLMediaElement, volumePercent: number) => {
    const { elementVolume, gain } = splitVolume(volumePercent)
    media.volume = elementVolume
    const amplifier = amplifiers.get(media) ?? (gain > 1 ? createAmplifier(media) : undefined)
    if (amplifier) {
        amplifier.gain.gain.value = gain
        resumeAmplifier(media)
    }
}

/**
 * A context created before the user interacted starts suspended - and a
 * suspended context means silence. Call when playback starts.
 */
export const resumeAmplifier = (media: HTMLMediaElement) => {
    const amplifier = amplifiers.get(media)
    if (amplifier?.context.state === 'suspended') {
        void amplifier.context.resume().catch(() => {})
    }
}
