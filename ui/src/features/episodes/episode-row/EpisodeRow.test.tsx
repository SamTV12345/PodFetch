import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../../test/api'
import { anEpisode } from '../../../../test/fixtures'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import useAudioPlayer from '../../player/AudioPlayerSlice'
import { EpisodeRow } from './EpisodeRow'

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
        const logged: unknown[] = []
        server.use(
            http.post(`${API}/api/v1/podcasts/episode`, async ({ request }) => {
                logged.push(await request.json())
                return new HttpResponse(null, { status: 200 })
            }),
        )
        const list = [anEpisode({ episode_id: 'a' }), anEpisode({ episode_id: 'b', total_time: 300 })]
        renderWithProviders(<EpisodeRow episode={list[1] as (typeof list)[number]} list={list} index={1} />)

        await userEvent.click(screen.getByRole('button', { name: 'Mark as played' }))
        await waitFor(() => expect(logged).toEqual([{ podcastEpisodeId: 'b', time: 300 }]))

        await userEvent.click(screen.getByRole('button', { name: 'Play' }))
        expect(useAudioPlayer.getState().queue).toBe(list)
        expect(useAudioPlayer.getState().currentPodcastEpisodeIndex).toBe(1)
    })
})
