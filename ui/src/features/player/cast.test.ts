import { describe, expect, it } from 'vitest'
import { type CastDevice, deviceKindKey, guessMimeFromUrl } from './cast'

describe('cast helpers', () => {
    it('guesses the MIME type from the extension, ignoring the query', () => {
        expect(guessMimeFromUrl('https://x/e.m4a?token=1')).toBe('audio/mp4')
        expect(guessMimeFromUrl('/e.OPUS')).toBe('audio/ogg')
        expect(guessMimeFromUrl('/e.mp3')).toBe('audio/mpeg')
        expect(guessMimeFromUrl('/no-extension')).toBe('audio/mpeg')
        expect(guessMimeFromUrl(null)).toBe('audio/mpeg')
    })

    it('names the device kind', () => {
        const device = (kind: string) => ({ kind }) as CastDevice
        expect(deviceKindKey(device('mopidy_http'))).toBe('cast-kind-mopidy')
        expect(deviceKindKey(device('chromecast_shared'))).toBe('cast-kind-shared')
        expect(deviceKindKey(device('chromecast'))).toBe('cast-kind-personal')
    })
})
