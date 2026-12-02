import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyVolume, resumeAmplifier, splitVolume } from './amplifier'

/** Just enough of WebAudio to see what the amplifier builds. */
class FakeAudioContext {
    static instances: FakeAudioContext[] = []
    state: AudioContextState = 'suspended'
    gainNode = { gain: { value: 1 }, connect: vi.fn((node) => node) }
    sources: HTMLMediaElement[] = []
    destination = {}
    resume = vi.fn(async () => {
        this.state = 'running'
    })
    constructor() {
        FakeAudioContext.instances.push(this)
    }
    createGain() {
        return this.gainNode
    }
    createMediaElementSource(media: HTMLMediaElement) {
        if (this.sources.includes(media)) {
            throw new Error('already connected')
        }
        this.sources.push(media)
        return { connect: vi.fn((node) => node) }
    }
}

afterEach(() => {
    vi.unstubAllGlobals()
    FakeAudioContext.instances = []
})

describe('splitVolume', () => {
    it('uses the element up to 100 % and the gain beyond', () => {
        expect(splitVolume(50)).toEqual({ elementVolume: 0.5, gain: 1 })
        expect(splitVolume(100)).toEqual({ elementVolume: 1, gain: 1 })
        expect(splitVolume(250)).toEqual({ elementVolume: 1, gain: 2.5 })
        expect(splitVolume(-10)).toEqual({ elementVolume: 0, gain: 1 })
    })
})

describe('applyVolume', () => {
    it('leaves WebAudio alone up to 100 %', () => {
        vi.stubGlobal('AudioContext', FakeAudioContext)
        const media = document.createElement('audio')

        applyVolume(media, 80)

        expect(media.volume).toBe(0.8)
        expect(FakeAudioContext.instances).toHaveLength(0)
    })

    it('amplifies beyond 100 % with one context per element, kept when turning down again', () => {
        vi.stubGlobal('AudioContext', FakeAudioContext)
        const media = document.createElement('audio')

        applyVolume(media, 300)
        applyVolume(media, 150)
        applyVolume(media, 60)

        expect(FakeAudioContext.instances).toHaveLength(1)
        const [context] = FakeAudioContext.instances
        expect(context?.gainNode.gain.value).toBe(1)
        expect(media.volume).toBe(0.6)
    })

    it('resumes a suspended context so the amplified sound is not silent', () => {
        vi.stubGlobal('AudioContext', FakeAudioContext)
        const media = document.createElement('audio')
        applyVolume(media, 200)
        const [context] = FakeAudioContext.instances

        resumeAmplifier(media)

        expect(context?.resume).toHaveBeenCalled()
    })

    it('still plays at up to 100 % without WebAudio', () => {
        vi.stubGlobal('AudioContext', undefined)
        const media = document.createElement('audio')

        applyVolume(media, 200)

        expect(media.volume).toBe(1)
    })
})
