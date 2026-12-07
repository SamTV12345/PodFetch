import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { usePlayerControls } from './usePlayerControls'

const sendCommand = vi.fn()
vi.mock('@/hooks/useCastSession', () => ({ useCastControls: () => ({ sendCommand }) }))

type Record = components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']
type CastSession = components['schemas']['CastSessionResponse']

const record = { podcastEpisode: { name: 'Episode', total_time: 200 } } as unknown as Record

const fakePlayer = () => ({ play: vi.fn(), pause: vi.fn() })

describe('usePlayerControls', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        sendCommand.mockClear()
        useStore.setState({
            podcastEpisodeRecord: record,
            audioPlayer: undefined,
            isPlaying: false,
            audioProgress: 25,
            castSession: null,
            castStatus: null,
        })
    })

    it('plays and pauses the local player', () => {
        const player = fakePlayer()
        useStore.setState({ audioPlayer: player as never })
        const { result } = renderHook(() => usePlayerControls())

        act(() => result.current.togglePlay())
        expect(player.play).toHaveBeenCalledTimes(1)
        expect(useStore.getState().isPlaying).toBe(true)

        act(() => vi.advanceTimersByTime(300))
        act(() => result.current.togglePlay())
        expect(player.pause).toHaveBeenCalledTimes(1)
        expect(useStore.getState().isPlaying).toBe(false)
    })

    it('ignores a second tap before the player caught up', () => {
        const player = fakePlayer()
        useStore.setState({ audioPlayer: player as never })
        const { result } = renderHook(() => usePlayerControls())

        act(() => result.current.togglePlay())
        act(() => result.current.togglePlay())

        expect(player.play).toHaveBeenCalledTimes(1)
        expect(player.pause).not.toHaveBeenCalled()
    })

    it('reports the local progress', () => {
        const { result } = renderHook(() => usePlayerControls())
        expect(result.current.percent).toBe(25)
        expect(result.current.isCasting).toBe(false)
    })

    it('controls and reports the remote player while casting', () => {
        const player = fakePlayer()
        useStore.setState({
            audioPlayer: player as never,
            castSession: { session_id: 's1', state: 'playing', position_secs: 50 } as CastSession,
            castStatus: { session_id: 's1', state: 'playing', position_secs: 100, volume: 1 },
        })
        const { result } = renderHook(() => usePlayerControls())

        expect(result.current.isCasting).toBe(true)
        expect(result.current.isPlaying).toBe(true)
        expect(result.current.percent).toBe(50)

        act(() => result.current.togglePlay())

        expect(sendCommand).toHaveBeenCalledWith({ cmd: 'pause' })
        expect(player.pause).not.toHaveBeenCalled()
    })
})
