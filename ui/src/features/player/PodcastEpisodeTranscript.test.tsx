import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from './AudioPlayerSlice'
import { activeSegment, PodcastEpisodeTranscript } from './PodcastEpisodeTranscript'
import { extendSelection } from './useMarkedAds'

const segments = [
    { idx: 0, startMs: 0, endMs: 4000, text: 'Hello and welcome.' },
    { idx: 1, startMs: 4000, endMs: 9000, speaker: 'Ana', text: 'Today: transcripts.' },
    { idx: 2, startMs: 9000, text: 'Bye.' },
]

afterEach(() => {
    useAudioPlayer.setState(useAudioPlayer.getInitialState())
    vi.restoreAllMocks()
})

describe('activeSegment', () => {
    it('is the segment covering the time', () => {
        expect(activeSegment(segments, 500)).toBe(0)
        expect(activeSegment(segments, 4000)).toBe(1)
        expect(activeSegment(segments, 60_000)).toBe(2)
        expect(activeSegment([{ idx: 0, text: 'no times' }], 500)).toBeUndefined()
    })
})

describe('PodcastEpisodeTranscript', () => {
    it('marks the spoken segment and plays from a segment when clicked', async () => {
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
        vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
        server.use(
            http.get(`${API}/api/v1/podcasts/episodes/:id/transcript`, () =>
                HttpResponse.json({ id: 't1', mimeType: 'text/vtt', source: 'whisper', status: 'done', segments }),
            ),
        )
        const episode = anEpisode({ episode_id: 'e1', local_url: 'http://localhost/e1.mp3' }).podcastEpisode
        renderWithProviders(<PodcastEpisodeTranscript podcastEpisode={episode} />)

        expect(await screen.findByText('Today: transcripts.')).toBeInTheDocument()
        act(() => useAudioPlayer.setState({ metadata: { currentTime: 5, duration: 20, percentage: 25 } }))
        expect(screen.getByText('Today: transcripts.').closest('li')).toHaveAttribute('aria-current', 'true')

        await userEvent.click(screen.getByText('Bye.'))
        await waitFor(() => expect(useAudioPlayer.getState().metadata?.currentTime).toBe(9))
        expect(useAudioPlayer.getState().queue).toEqual(['e1'])
    })

    it('says so when there is no transcript', async () => {
        server.use(
            http.get(`${API}/api/v1/podcasts/episodes/:id/transcript`, () => new HttpResponse(null, { status: 404 })),
        )
        renderWithProviders(<PodcastEpisodeTranscript podcastEpisode={anEpisode().podcastEpisode} />)
        expect(await screen.findByText('No transcript available')).toBeInTheDocument()
    })
})

describe('marking an ad', () => {
    const lines = ['Hello.', 'Covered California is here.', 'Enroll today.', 'Back to the king.'].map((text, idx) => ({
        idx,
        startMs: idx * 10_000,
        endMs: (idx + 1) * 10_000,
        text,
    }))
    const preferences = { enabled: true, skipDetectedAds: true }

    /** A small server that keeps the marked ads. */
    const setup = (role: string) => {
        let marked: { startMs: number; endMs: number }[] = []
        const requests: unknown[] = []
        server.use(
            http.get(`${API}/api/v1/podcasts/episodes/:id/transcript`, () =>
                HttpResponse.json({
                    id: 't1',
                    mimeType: 'text/vtt',
                    source: 'whisper',
                    status: 'done',
                    segments: lines,
                }),
            ),
            http.get(`${API}/api/v1/users/:username`, () => HttpResponse.json({ username: 'me', role })),
            http.get(`${API}/api/v1/podcasts/episodes/:id/sponsorblock`, () =>
                HttpResponse.json({
                    preferences,
                    segments: marked.map((ad) => ({
                        ...ad,
                        uuid: `marked-a1-${ad.startMs}`,
                        markedAdId: 'a1',
                        source: 'marked',
                        category: 'sponsor',
                        actionType: 'skip',
                    })),
                }),
            ),
            http.post(`${API}/api/v1/podcasts/episodes/:id/marked-ads`, async ({ request }) => {
                const body = (await request.json()) as { startMs: number; endMs: number }
                requests.push(body)
                marked = [body]
                return HttpResponse.json({ id: 'a1', text: 'ad' })
            }),
            http.delete(`${API}/api/v1/marked-ads/:id`, ({ params }) => {
                requests.push(params.id)
                marked = []
                return new HttpResponse(null, { status: 204 })
            }),
        )
        renderWithProviders(
            <PodcastEpisodeTranscript podcastEpisode={anEpisode({ episode_id: 'e1' }).podcastEpisode} />,
        )
        return requests
    }

    it('takes the lines from the first to the last one picked, in any order', () => {
        const first = extendSelection(null, 5)
        expect(first).toEqual({ from: 5, to: 5 })
        const range = extendSelection(first, 2)
        expect(range).toEqual({ from: 2, to: 5 })
        // Picking again starts over.
        expect(extendSelection(range, 7)).toEqual({ from: 7, to: 7 })
    })

    it('sends the picked lines, shows them as an ad and takes it back', async () => {
        const requests = setup('admin')
        await userEvent.click(await screen.findByRole('button', { name: 'Mark an ad' }))
        const save = screen.getByRole('button', { name: 'Mark as ad' })
        expect(save).toBeDisabled()

        await userEvent.click(screen.getByText('Covered California is here.'))
        await userEvent.click(screen.getByText('Enroll today.'))
        // Picking a line must not play from it.
        expect(useAudioPlayer.getState().queue).toEqual([])
        expect(screen.getByRole('button', { name: /Enroll/ })).toHaveAttribute('aria-pressed', 'true')
        expect(screen.getByRole('button', { name: /Back to/ })).toHaveAttribute('aria-pressed', 'false')
        await userEvent.click(save)

        await waitFor(() => expect(requests).toEqual([{ startMs: 10_000, endMs: 30_000 }]))
        // One heading for the two lines.
        expect(await screen.findAllByText('Marked ad')).toHaveLength(1)

        await userEvent.click(screen.getByRole('button', { name: 'Not an ad' }))
        await waitFor(() => expect(screen.queryByText('Marked ad')).not.toBeInTheDocument())
        expect(requests).toHaveLength(2)
        expect(requests[1]).toBe('a1')
    })

    it('is not offered to listeners, whom the server would refuse', async () => {
        setup('user')
        expect(await screen.findByText('Enroll today.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Mark an ad' })).not.toBeInTheDocument()
    })
})
