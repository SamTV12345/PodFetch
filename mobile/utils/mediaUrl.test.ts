import { appendApiKeyToUrl, getAuthenticatedMediaUrl, remoteMediaUrl } from './mediaUrl'

describe('appendApiKeyToUrl', () => {
    it('leaves the URL alone without a key', () => {
        expect(appendApiKeyToUrl('https://pod.example/a.mp3', null)).toBe('https://pod.example/a.mp3')
    })

    it('adds the key next to existing parameters', () => {
        expect(appendApiKeyToUrl('https://pod.example/a.mp3?t=1', 'k 1')).toBe(
            'https://pod.example/a.mp3?t=1&apiKey=k+1',
        )
    })

    it('still appends to a relative URL', () => {
        expect(appendApiKeyToUrl('/a.mp3', 'k&1')).toBe('/a.mp3?apiKey=k%261')
    })
})

describe('getAuthenticatedMediaUrl', () => {
    it('resolves a server path against the server without a double slash', () => {
        expect(getAuthenticatedMediaUrl('/podcasts/a.mp3', 'https://pod.example/', null)).toBe(
            'https://pod.example/podcasts/a.mp3',
        )
    })

    it('keeps absolute URLs and adds the key', () => {
        expect(getAuthenticatedMediaUrl('https://cdn.example/a.mp3', 'https://pod.example', 'key')).toBe(
            'https://cdn.example/a.mp3?apiKey=key',
        )
    })

    it('returns the URL unchanged without a server', () => {
        expect(getAuthenticatedMediaUrl('/a.mp3', null, 'key')).toBe('/a.mp3')
    })
})

describe('remoteMediaUrl', () => {
    it('streams the server copy with the key', () => {
        expect(
            remoteMediaUrl({ local_url: '/podcasts/a.mp3', url: 'https://cdn/a.mp3' }, 'https://pod.example', 'k'),
        ).toBe('https://pod.example/podcasts/a.mp3?apiKey=k')
    })

    it('falls back to the feed file without a server copy or server', () => {
        expect(remoteMediaUrl({ local_url: '', url: 'https://cdn/a.mp3' }, 'https://pod.example', 'k')).toBe(
            'https://cdn/a.mp3',
        )
        expect(remoteMediaUrl({ local_url: '/a.mp3', url: 'https://cdn/a.mp3' }, null, null)).toBe('https://cdn/a.mp3')
    })

    it('is empty when there is nothing to play', () => {
        expect(remoteMediaUrl({}, 'https://pod.example', null)).toBe('')
    })
})
