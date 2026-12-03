import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiGet } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from '../player/AudioPlayerSlice'
import { PlaylistDetailPage } from './PlaylistDetailPage'

const history = (position: number) => ({
    action: 'play' as const,
    device: 'webview',
    episode: 'b',
    podcast: 'p1',
    position,
    total: 600,
    started: 0,
    timestamp: '2026-01-01T00:00:00Z',
})

afterEach(() => {
    useAudioPlayer.setState(useAudioPlayer.getInitialState())
    vi.restoreAllMocks()
})

describe('PlaylistDetailPage', () => {
    it('continues, restarts from the first episode, or plays from any episode on', async () => {
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
        vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
        server.use(
            apiGet('/api/v1/playlist/{playlist_id}', {
                id: 'pl1',
                name: 'Morning',
                items: [
                    anEpisode({ episode_id: 'a', name: 'First', total_time: 600 }, history(120)),
                    anEpisode({ episode_id: 'b', name: 'Second', total_time: 600 }, history(300)),
                ],
            }),
        )
        renderWithProviders(
            <Routes>
                <Route path="/playlist/:id" element={<PlaylistDetailPage />} />
            </Routes>,
            { route: '/playlist/pl1' },
        )

        // 2 × 10 min; 2 + 5 min heard, so 13 min are left.
        expect(await screen.findByText('2 episodes · 20 min · 13 min left')).toBeInTheDocument()

        await userEvent.click(screen.getByRole('button', { name: 'Continue listening' }))
        expect(useAudioPlayer.getState()).toMatchObject({ queue: ['a', 'b'], currentIndex: 0 })
        expect(useAudioPlayer.getState().metadata?.currentTime).toBe(120)

        await userEvent.click(screen.getByRole('button', { name: 'More actions' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Play from the beginning' }))
        await waitFor(() => expect(useAudioPlayer.getState().metadata?.currentTime).toBe(0))

        await userEvent.click(screen.getAllByRole('button', { name: /^Play$/ })[1] as HTMLElement)
        await waitFor(() => expect(useAudioPlayer.getState().currentIndex).toBe(1))
        expect(useAudioPlayer.getState().metadata?.currentTime).toBe(300)
    })
})
