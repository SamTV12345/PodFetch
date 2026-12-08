import { act, renderHook } from '@testing-library/react-native'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { usePlayerControls } from './usePlayerControls'

const mockSendCommand = jest.fn()
jest.mock('@/hooks/useCastSession', () => ({ useCastControls: () => ({ sendCommand: mockSendCommand }) }))

type Record = components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']
type CastSession = components['schemas']['CastSessionResponse']

const record = { podcastEpisode: { name: 'Episode', total_time: 200 } } as unknown as Record

const fakePlayer = () => ({ play: jest.fn(), pause: jest.fn() })

describe('usePlayerControls', () => {
    afterEach(() => {
        jest.useRealTimers()
    })

    beforeEach(() => {
        jest.useFakeTimers()
        mockSendCommand.mockClear()
        useStore.setState({
            podcastEpisodeRecord: record,
            audioPlayer: undefined,
            isPlaying: false,
            audioProgress: 25,
            castSession: null,
            castStatus: null,
        })
    })

    it('plays and pauses the local player', async () => {
        const player = fakePlayer()
        useStore.setState({ audioPlayer: player as never })
        const { result } = await renderHook(() => usePlayerControls())

        await act(() => result.current.togglePlay())
        expect(player.play).toHaveBeenCalledTimes(1)
        expect(useStore.getState().isPlaying).toBe(true)

        await act(() => jest.advanceTimersByTime(300))
        await act(() => result.current.togglePlay())
        expect(player.pause).toHaveBeenCalledTimes(1)
        expect(useStore.getState().isPlaying).toBe(false)
    })

    it('ignores a second tap before the player caught up', async () => {
        const player = fakePlayer()
        useStore.setState({ audioPlayer: player as never })
        const { result } = await renderHook(() => usePlayerControls())

        await act(() => result.current.togglePlay())
        await act(() => result.current.togglePlay())

        expect(player.play).toHaveBeenCalledTimes(1)
        expect(player.pause).not.toHaveBeenCalled()
    })

    it('reports the local progress', async () => {
        const { result } = await renderHook(() => usePlayerControls())
        expect(result.current.percent).toBe(25)
        expect(result.current.isCasting).toBe(false)
    })

    it('controls and reports the remote player while casting', async () => {
        const player = fakePlayer()
        useStore.setState({
            audioPlayer: player as never,
            castSession: { session_id: 's1', state: 'playing', position_secs: 50 } as CastSession,
            castStatus: { session_id: 's1', state: 'playing', position_secs: 100, volume: 1 },
        })
        const { result } = await renderHook(() => usePlayerControls())

        expect(result.current.isCasting).toBe(true)
        expect(result.current.isPlaying).toBe(true)
        expect(result.current.percent).toBe(50)

        await act(() => result.current.togglePlay())

        expect(mockSendCommand).toHaveBeenCalledWith({ cmd: 'pause' })
        expect(player.pause).not.toHaveBeenCalled()
    })
})
