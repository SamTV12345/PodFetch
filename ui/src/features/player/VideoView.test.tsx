import { act, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { anEpisode } from '../../../test/fixtures'
import { renderWithProviders } from '../../../test/render'
import useAudioPlayer from './AudioPlayerSlice'
import { DetailedAudioPlayer } from './DetailedAudioPlayer'
import { cacheQueue } from './queue'

const audio = anEpisode({ episode_id: 'a', name: 'Audio', local_url: 'http://localhost/a.mp3' })
const video = anEpisode({ episode_id: 'v', name: 'Video', local_url: 'http://localhost/v/1', is_video: true })
const unlabelled = anEpisode({ episode_id: 'u', name: 'Unlabelled', local_url: 'http://localhost/u/1' })

const open = (episode: ReturnType<typeof anEpisode>) => {
    useAudioPlayer.setState({ queue: [episode.podcastEpisode.episode_id], currentIndex: 0 })
    const { queryClient } = renderWithProviders(<DetailedAudioPlayer />)
    act(() => cacheQueue(queryClient, [episode]))
}

afterEach(() => useAudioPlayer.setState(useAudioPlayer.getInitialState()))

describe('the full player with video', () => {
    it('shows the cover for an audio episode', async () => {
        open(audio)
        await screen.findByRole('heading', { name: 'Audio' })
        expect(screen.queryByRole('button', { name: 'Full screen' })).not.toBeInTheDocument()
        expect(document.getElementById('audio-player')?.closest('[hidden]')).not.toBeNull()
    })

    it('shows the video in place of the cover, with full screen', async () => {
        open(video)
        expect(await screen.findByRole('button', { name: 'Full screen' })).toBeInTheDocument()
        // The one media element moved out of its hidden parking spot into the frame.
        expect(document.getElementById('audio-player')?.closest('[hidden]')).toBeNull()
        expect(screen.queryByRole('tab', { name: 'Video' })).not.toBeInTheDocument()
    })

    it('switches to the video once the file turns out to have a picture', async () => {
        open(unlabelled)
        await screen.findByRole('heading', { name: 'Unlabelled' })
        expect(screen.queryByRole('button', { name: 'Full screen' })).not.toBeInTheDocument()

        const media = document.getElementById('audio-player') as HTMLVideoElement
        Object.defineProperty(media, 'videoWidth', { value: 1280, configurable: true })
        act(() => {
            media.dispatchEvent(new Event('loadedmetadata'))
        })
        expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument()
    })
})
