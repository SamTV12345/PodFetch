import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { enqueueSnackbar } from '@/lib/toast'
import { API } from '../../../../test/api'
import { anEpisode } from '../../../../test/fixtures'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import useAudioPlayer from '../../player/AudioPlayerSlice'
import { EpisodeRow } from './EpisodeRow'

vi.mock(import('@/lib/toast'), async (importOriginal) => ({ ...(await importOriginal()), enqueueSnackbar: vi.fn() }))

describe('EpisodeRow', () => {
    it('favors the episode', async () => {
        let favored: unknown
        server.use(
            http.put(`${API}/api/v1/podcasts/:id/episodes/favor`, async ({ request }) => {
                favored = await request.json()
                return new HttpResponse(null, { status: 200 })
            }),
        )
        const episode = anEpisode({ name: 'Pilot', favored: false })
        renderWithProviders(<EpisodeRow episode={episode} list={[episode]} index={0} />)

        await userEvent.click(screen.getByRole('button', { name: 'Add to favorites' }))

        await waitFor(() => expect(favored).toEqual({ favored: true }))
    })

    it('marks the episode as played and plays the list from it', async () => {
        const marked: unknown[] = []
        server.use(
            http.put(`${API}/api/v1/podcasts/episode/:id/played`, async ({ request, params }) => {
                marked.push({ id: params.id, ...((await request.json()) as object) })
                return HttpResponse.json({ changed: true })
            }),
        )
        const list = [anEpisode({ episode_id: 'a' }), anEpisode({ episode_id: 'b', total_time: 300 })]
        renderWithProviders(<EpisodeRow episode={list[1] as (typeof list)[number]} list={list} index={1} />)

        await userEvent.click(screen.getByRole('button', { name: 'Mark as played' }))
        await waitFor(() => expect(marked).toEqual([{ id: 'b', played: true }]))

        await userEvent.click(screen.getByRole('button', { name: 'Play' }))
        expect(useAudioPlayer.getState().queue).toEqual(['a', 'b'])
        expect(useAudioPlayer.getState().currentIndex).toBe(1)
    })

    it('marks a played episode as unplayed again', async () => {
        const marked: unknown[] = []
        server.use(
            http.put(`${API}/api/v1/podcasts/episode/:id/played`, async ({ request }) => {
                marked.push(await request.json())
                return HttpResponse.json({ changed: true })
            }),
        )
        const episode = playedEpisode()
        renderWithProviders(<EpisodeRow episode={episode} list={[episode]} index={0} />)

        const toggle = screen.getByRole('button', { name: 'Mark as unplayed' })
        expect(toggle).toHaveAttribute('aria-pressed', 'true')
        await userEvent.click(toggle)

        await waitFor(() => expect(marked).toEqual([{ played: false }]))
    })

    it('does not count marking as listening time', async () => {
        const logged: unknown[] = []
        server.use(
            http.post(`${API}/api/v1/podcasts/episode`, async ({ request }) => {
                logged.push(await request.json())
                return new HttpResponse(null, { status: 200 })
            }),
        )
        let marked = false
        server.use(
            http.put(`${API}/api/v1/podcasts/episode/:id/played`, () => {
                marked = true
                return HttpResponse.json({ changed: true })
            }),
        )
        const episode = anEpisode({ episode_id: 'a', total_time: 300 })
        renderWithProviders(<EpisodeRow episode={episode} list={[episode]} index={0} />)

        await userEvent.click(screen.getByRole('button', { name: 'Mark as played' }))

        await waitFor(() => expect(marked).toBe(true))
        expect(logged).toEqual([])
    })

    it('says so when the server refuses', async () => {
        server.use(http.put(`${API}/api/v1/podcasts/episode/:id/played`, () => new HttpResponse(null, { status: 500 })))
        const episode = playedEpisode()
        renderWithProviders(<EpisodeRow episode={episode} list={[episode]} index={0} />)

        await userEvent.click(screen.getByRole('button', { name: 'Mark as unplayed' }))

        await waitFor(() =>
            expect(enqueueSnackbar).toHaveBeenCalledWith('Could not change the played state.', { variant: 'error' }),
        )
    })
})

/** An episode listened to the end. */
const playedEpisode = () =>
    anEpisode(
        { episode_id: 'done', total_time: 300 },
        {
            device: 'webview',
            episode: 'done',
            guid: 'guid-1',
            podcast: 'podcast-1',
            started: 0,
            action: 'play',
            position: 300,
            total: 300,
            timestamp: '2026-01-01T00:00:00Z',
        },
    )
