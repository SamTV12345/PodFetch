import { renderHook } from '@testing-library/react-native'
import { useSegments } from 'expo-router'
import { AUDIO_PLAYER_HEIGHT } from '@/components/AudioPlayer'
import { useStore } from '@/store/store'
import { useAudioPlayerPadding } from './useAudioPlayerPadding'
import { useIsAudioPlayerShown } from './useIsAudioPlayerShown'

jest.mock('expo-router', () => ({ useSegments: jest.fn(() => []) }))

describe('useIsAudioPlayerShown', () => {
    it.each([
        [['server-setup'], false],
        [['player'], false],
        [['(tabs)', 'index'], false],
        [['podcasts', '[id]'], true],
        [['downloads'], true],
    ])('on %p shows the mini player: %p', async (segments, shown) => {
        jest.mocked(useSegments).mockReturnValue(segments as never)

        const { result } = await renderHook(() => useIsAudioPlayerShown())

        expect(result.current).toBe(shown)
    })
})

describe('useAudioPlayerPadding', () => {
    it('leaves room for the tab bar only while nothing plays', async () => {
        useStore.setState({ podcastEpisodeRecord: undefined })

        const { result } = await renderHook(() => useAudioPlayerPadding())

        expect(result.current).toEqual({
            isPlayerActive: false,
            contentPaddingBottom: 100,
            listPaddingBottom: 100,
            playerPadding: 0,
        })
    })

    it('adds the mini player height while an episode is loaded', async () => {
        useStore.setState({ podcastEpisodeRecord: {} as never })

        const { result } = await renderHook(() => useAudioPlayerPadding())

        expect(result.current.isPlayerActive).toBe(true)
        expect(result.current.playerPadding).toBe(AUDIO_PLAYER_HEIGHT + 16)
        expect(result.current.contentPaddingBottom).toBe(100 + AUDIO_PLAYER_HEIGHT + 16)
    })
})
