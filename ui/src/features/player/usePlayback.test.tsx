import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { components } from '../../../schema'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from './AudioPlayerSlice'
import { MediaSlot, useMediaElement } from './PlayerProvider'
import { ReplayDialog } from './ReplayDialog'
import { usePlayback } from './usePlayback'

const history = (position: number): components['schemas']['EpisodeDto'] => ({
    action: 'play',
    device: 'webview',
    episode: 'e1',
    podcast: 'p1',
    position,
    started: 0,
    timestamp: '2026-01-01T00:00:00Z',
})
const finished = anEpisode({ episode_id: 'e1', total_time: 600, local_url: 'http://localhost/e1.mp3' }, history(598))
const halfway = anEpisode({ episode_id: 'e2', total_time: 600, local_url: 'http://localhost/e2.mp3' }, history(300))

let playback: ReturnType<typeof usePlayback>
let media: HTMLMediaElement
const Probe = () => {
    playback = usePlayback()
    media = useMediaElement()
    return null
}

const setup = (ui = <ReplayDialog />) => {
    const saved: unknown[] = []
    server.use(
        http.post(`${API}/api/v1/podcasts/episode`, async ({ request }) => {
            saved.push(await request.json())
            return HttpResponse.json({})
        }),
    )
    renderWithProviders(
        <>
            <Probe />
            {ui}
        </>,
    )
    // jsdom cannot play media.
    vi.spyOn(media, 'play').mockResolvedValue()
    vi.spyOn(media, 'pause').mockImplementation(() => {})
    vi.spyOn(media, 'load').mockImplementation(() => {})
    return { saved }
}

afterEach(() => {
    useAudioPlayer.setState(useAudioPlayer.getInitialState())
    vi.restoreAllMocks()
})

describe('usePlayback', () => {
    it('continues an episode where it was left and queues the list', async () => {
        setup()
        await act(() => playback.playList([finished, halfway], 1))

        expect(useAudioPlayer.getState()).toMatchObject({ queue: ['e1', 'e2'], currentIndex: 1 })
        expect(media.src).toBe('http://localhost/e2.mp3')
        expect(useAudioPlayer.getState().metadata?.currentTime).toBe(300)
    })

    it('asks before replaying a finished episode and starts over when confirmed', async () => {
        const { saved } = setup()
        await act(() => playback.playList([finished, halfway], 0))

        const dialog = await screen.findByRole('dialog')
        expect(media.src).toBe('')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Restart playing' }))

        await waitFor(() => expect(media.src).toBe('http://localhost/e1.mp3'))
        expect(useAudioPlayer.getState().metadata?.currentTime).toBe(0)
        await waitFor(() => expect(saved).toEqual([{ podcastEpisodeId: 'e1', time: 0 }]))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('only seeks when a position in the loaded episode is played (chapters, transcript)', async () => {
        setup()
        await act(() => playback.playList([halfway], 0))
        const load = vi.mocked(media.load)
        load.mockClear()

        await act(() => playback.playEpisode(halfway, { seconds: 42 }))

        expect(load).not.toHaveBeenCalled()
        expect(media.currentTime).toBe(42)
    })
})

describe('MediaSlot', () => {
    it('shows the media element while mounted and parks it again afterwards', () => {
        const { rerender } = renderWithProviders(
            <>
                <Probe />
                <div data-testid="slot">
                    <MediaSlot className="video" />
                </div>
            </>,
        )
        expect(screen.getByTestId('slot')).toContainElement(media)
        expect(media.className).toBe('video')

        rerender(<Probe />)

        expect(media.isConnected).toBe(true)
        expect(media.className).toBe('hidden')
        expect(media.parentElement).toHaveAttribute('hidden')
    })
})
