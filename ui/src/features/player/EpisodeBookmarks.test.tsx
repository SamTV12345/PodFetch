import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { components } from '../../../schema'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from './AudioPlayerSlice'
import { EpisodeBookmarks } from './EpisodeBookmarks'

type Bookmark = components['schemas']['Bookmark']

const bookmark = (id: string, position: number, note: string): Bookmark => ({
    id,
    position,
    note,
    createdAt: '2026-12-22T00:00:00',
})

// A small server that keeps the bookmarks.
let stored: Bookmark[] = []

beforeEach(() => {
    stored = [bookmark('b1', 65, 'Buchtipp')]
    server.use(
        http.get(`${API}/api/v1/podcasts/episodes/:id/bookmarks`, () => HttpResponse.json(stored)),
        http.post(`${API}/api/v1/podcasts/episodes/:id/bookmarks`, async ({ request }) => {
            const { position, note } = (await request.json()) as { position: number; note: string }
            stored = [...stored, bookmark(`b${stored.length + 1}`, position, note)]
            return HttpResponse.json(stored.at(-1))
        }),
        http.delete(`${API}/api/v1/bookmarks/:id`, ({ params }) => {
            stored = stored.filter((item) => item.id !== params.id)
            return new HttpResponse(null, { status: 204 })
        }),
    )
})

afterEach(() => {
    useAudioPlayer.setState(useAudioPlayer.getInitialState())
    vi.restoreAllMocks()
})

const episode = anEpisode({ episode_id: 'e1', local_url: 'http://localhost/e1.mp3' }).podcastEpisode

describe('EpisodeBookmarks', () => {
    it('sets a bookmark with a note at the current time', async () => {
        renderWithProviders(<EpisodeBookmarks podcastEpisode={episode} />)
        await screen.findByText('Buchtipp')
        act(() => useAudioPlayer.setState({ metadata: { currentTime: 125.8, duration: 600, percentage: 20 } }))

        await userEvent.type(screen.getByLabelText('Note (optional)'), 'Studie nachlesen')
        await userEvent.click(screen.getByRole('button', { name: 'Set bookmark at 2:05' }))

        expect(await screen.findByRole('button', { name: 'Play from 2:05: Studie nachlesen' })).toBeInTheDocument()
        expect(screen.getByLabelText('Note (optional)')).toHaveValue('')
    })

    it('plays from a bookmark', async () => {
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
        vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
        renderWithProviders(<EpisodeBookmarks podcastEpisode={episode} />)

        await userEvent.click(await screen.findByRole('button', { name: 'Play from 1:05: Buchtipp' }))

        await waitFor(() => expect(useAudioPlayer.getState().metadata?.currentTime).toBe(65))
    })

    it('deletes a bookmark', async () => {
        renderWithProviders(<EpisodeBookmarks podcastEpisode={episode} />)

        await userEvent.click(await screen.findByRole('button', { name: 'Delete bookmark at 1:05' }))

        expect(await screen.findByText(/No bookmarks yet/)).toBeInTheDocument()
    })
})
