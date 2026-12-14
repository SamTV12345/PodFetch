import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from './AudioPlayerSlice'
import { MediaEngine } from './MediaEngine'
import { PlayerProgressBar } from './PlayerProgressBar'
import { PlayerTimeControls } from './PlayerTimeControls'
import { cacheQueue } from './queue'

const first = anEpisode({ episode_id: 'e1', name: 'First', total_time: 600, local_url: 'http://localhost/e1.mp3' })
const second = anEpisode({ episode_id: 'e2', name: 'Second', total_time: 900, local_url: 'http://localhost/e2.mp3' })

/** jsdom has no media playback: a media element that only keeps its state and fires the events. */
const fakePlayback = (media: HTMLMediaElement) => {
    let paused = true
    Object.defineProperties(media, {
        paused: { get: () => paused },
        duration: { value: 600, configurable: true },
        currentTime: { value: 0, writable: true },
        play: {
            value: async () => {
                paused = false
                media.dispatchEvent(new Event('playing'))
            },
        },
        pause: {
            value: () => {
                paused = true
                media.dispatchEvent(new Event('pause'))
            },
        },
        load: { value: () => {} },
    })
}

const setup = ({ playing = false } = {}) => {
    const saved: { podcastEpisodeId: string; time: number }[] = []
    server.use(
        http.post(`${API}/api/v1/podcasts/episode`, async ({ request }) => {
            saved.push((await request.json()) as { podcastEpisodeId: string; time: number })
            return HttpResponse.json({})
        }),
    )
    useAudioPlayer.setState({
        queue: ['e1', 'e2'],
        currentIndex: 0,
        metadata: { currentTime: 0, duration: 600, percentage: 0 },
        volume: 100,
        isPlaying: false,
    })
    // The drawer and the detailed player both show controls; the engine exists once.
    const { queryClient } = renderWithProviders(
        <>
            <MediaEngine />
            <PlayerTimeControls />
            <PlayerTimeControls />
            <PlayerProgressBar />
        </>,
    )
    act(() => cacheQueue(queryClient, [first, second]))
    const media = document.getElementById('audio-player') as HTMLMediaElement
    fakePlayback(media)
    if (playing) {
        void media.play()
    }
    return { media, saved }
}

beforeEach(() => {
    useAudioPlayer.setState(useAudioPlayer.getInitialState())
})
afterEach(() => {
    useAudioPlayer.setState(useAudioPlayer.getInitialState())
})

describe('player', () => {
    it('pauses and saves the position', async () => {
        const { media, saved } = setup({ playing: true })
        media.currentTime = 42
        const [pause] = await screen.findAllByRole('button', { name: 'Pause' })
        await userEvent.click(pause as HTMLElement)

        expect(media.paused).toBe(true)
        await waitFor(() => expect(saved).toEqual([{ podcastEpisodeId: 'e1', time: 42 }]))
        expect(screen.getAllByRole('button', { name: 'Play' })).toHaveLength(2)
    })

    it('handles each shortcut once, however many controls are on screen', async () => {
        const { media } = setup()
        await userEvent.keyboard('l')
        expect(media.currentTime).toBe(30)

        await userEvent.keyboard('k')
        expect(media.paused).toBe(false)

        await userEvent.keyboard('{ArrowDown}')
        expect(useAudioPlayer.getState().volume).toBe(95)
    })

    it('skips to the next queued episode', async () => {
        const { media } = setup()
        const [previous] = screen.getAllByRole('button', { name: 'Previous episode' })
        expect(previous).toBeDisabled()

        await userEvent.click(screen.getAllByRole('button', { name: 'Next episode' })[0] as HTMLElement)

        expect(useAudioPlayer.getState().currentIndex).toBe(1)
        expect(media.src).toBe('http://localhost/e2.mp3')
    })

    it('keeps the playback speed for the next episode and after a reload', () => {
        const { media } = setup()
        act(() => useAudioPlayer.getState().setPlayBackRate(1.5))

        // load() resets playbackRate to defaultPlaybackRate, so both must hold the speed.
        expect(media.playbackRate).toBe(1.5)
        expect(media.defaultPlaybackRate).toBe(1.5)
        expect(localStorage.getItem('playbackRate')).toBe('1.5')
        localStorage.removeItem('playbackRate')
    })

    it('seeks with the progress bar: Home, End and a drag', async () => {
        const { media } = setup()
        const slider = screen.getByRole('slider', { name: 'Playback position' })
        slider.getBoundingClientRect = () => ({ left: 0, width: 200 }) as DOMRect

        slider.focus()
        await userEvent.keyboard('{End}')
        expect(media.currentTime).toBe(600)
        await userEvent.keyboard('{Home}')
        expect(media.currentTime).toBe(0)

        fireEvent.pointerDown(slider, { clientX: 20, pointerId: 1 })
        fireEvent.pointerMove(slider, { clientX: 50, pointerId: 1 })
        // The readout follows the thumb before the audio seeks.
        expect(slider).toHaveAttribute('aria-valuenow', '25')
        expect(media.currentTime).toBe(0)
        fireEvent.pointerUp(slider, { clientX: 50, pointerId: 1 })
        expect(media.currentTime).toBe(150)
    })
})
