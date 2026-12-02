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
