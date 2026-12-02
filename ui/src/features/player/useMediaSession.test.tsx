import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMediaSession } from './useMediaSession'
import type { PlayerControls } from './usePlayerControls'

const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>()
const session = {
    metadata: null as MediaMetadata | null,
    playbackState: 'none' as MediaSessionPlaybackState,
    setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) =>
        handlers.set(action, handler),
}

const controls = () =>
    ({
        isPlaying: true,
        play: vi.fn(),
        pause: vi.fn(),
        seekBy: vi.fn(),
        seekTo: vi.fn(),
        playPrevious: vi.fn(),
        playNext: vi.fn(),
    }) as unknown as PlayerControls

beforeEach(() => {
    Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true })
    vi.stubGlobal(
        'MediaMetadata',
        class {
            constructor(init: MediaMetadataInit) {
                Object.assign(this, init)
            }
        },
    )
})
afterEach(() => {
    // Unmount while the fake session still exists.
    cleanup()
    handlers.clear()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'mediaSession')
})

const fire = (action: MediaSessionAction, details: Partial<MediaSessionActionDetails> = {}) =>
    handlers.get(action)?.({ action, ...details } as MediaSessionActionDetails)

describe('useMediaSession', () => {
    it('tells the OS what plays', () => {
        renderHook(() => useMediaSession(controls(), { title: 'Episode', artist: 'Show', artwork: '/a.jpg' }))
        expect(session.metadata).toMatchObject({ title: 'Episode', artist: 'Show', album: 'PodFetch' })
        expect(session.playbackState).toBe('playing')
    })

    it('routes the OS controls to the player, always the current controls', () => {
        const first = controls()
        const current = controls()
        const { rerender } = renderHook(({ c }) => useMediaSession(c, { title: '', artist: '', artwork: '' }), {
            initialProps: { c: first },
        })
        rerender({ c: current })

        fire('pause')
        fire('seekforward', { seekOffset: 10 })
        fire('seekbackward')
        fire('seekto', { seekTime: 120 })
        fire('nexttrack')

        expect(first.pause).not.toHaveBeenCalled()
        expect(current.pause).toHaveBeenCalled()
        expect(current.seekBy).toHaveBeenNthCalledWith(1, 10)
        expect(current.seekBy).toHaveBeenNthCalledWith(2, -30)
        expect(current.seekTo).toHaveBeenCalledWith(120)
        expect(current.playNext).toHaveBeenCalled()
    })

    it('removes its handlers on unmount', () => {
        const { unmount } = renderHook(() => useMediaSession(controls(), { title: '', artist: '', artwork: '' }))
        unmount()
        expect([...handlers.values()].every((handler) => handler === null)).toBe(true)
    })
})
