import { deviceKindKey, guessMimeFromUrl, isAgentOnline } from './cast'

describe('guessMimeFromUrl', () => {
    it.each([
        ['https://x/e.m4a?apiKey=1', 'audio/mp4'],
        ['/e.OPUS', 'audio/ogg'],
        ['/e.ogg', 'audio/ogg'],
        ['/e.flac', 'audio/flac'],
        ['/e.mp4', 'audio/mp4'],
        ['/e.mp3', 'audio/mpeg'],
        ['/no-extension', 'audio/mpeg'],
        [null, 'audio/mpeg'],
    ])('%p is sent as %p', (url, mime) => {
        expect(guessMimeFromUrl(url)).toBe(mime)
    })
})

it('names the device kind, Mopidy included', () => {
    expect(deviceKindKey({ kind: 'mopidy_http' })).toBe('cast-kind-mopidy')
    expect(deviceKindKey({ kind: 'chromecast_shared' })).toBe('cast-kind-shared')
    expect(deviceKindKey({ kind: 'chromecast_personal' })).toBe('cast-kind-personal')
})

it('counts an agent as online for a minute after its last heartbeat', () => {
    const now = Date.parse('2026-06-01T12:00:00Z')
    expect(isAgentOnline('a', '2026-06-01T11:59:01Z', now)).toBe(true)
    expect(isAgentOnline('a', '2026-06-01T11:59:00Z', now)).toBe(false)
    expect(isAgentOnline(null, '2026-06-01T11:59:59Z', now)).toBe(false)
    expect(isAgentOnline('a', null, now)).toBe(false)
    expect(isAgentOnline('a', 'kaputt', now)).toBe(false)
})
