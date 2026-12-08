import { fireEvent, screen } from '@testing-library/react-native'
import { router } from 'expo-router'
import { useStore } from '@/store/store'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'
import { AudioPlayer } from './AudioPlayer'

const loaded = () => {
    const player = { play: jest.fn(), pause: jest.fn() }
    useStore.setState({
        podcastEpisodeRecord: {
            podcastEpisode: anEpisode({ name: 'Folge 3' }),
            podcast: aPodcast(),
            episode: {} as never,
        },
        audioPlayer: player as never,
        isPlaying: false,
        audioProgress: 40,
    })
    return player
}

beforeEach(() => useStore.getState().clearCastSession())

it('stays out of the way while nothing is loaded', async () => {
    useStore.setState({ podcastEpisodeRecord: undefined })

    await renderWithProviders(<AudioPlayer />)

    expect(screen.queryByRole('button', { name: 'now-playing' })).toBeNull()
})

it('plays without opening the full player', async () => {
    const player = loaded()
    await renderWithProviders(<AudioPlayer />)

    await fireEvent.press(screen.getByRole('button', { name: 'play' }), { stopPropagation: jest.fn() })

    expect(player.play).toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'pause' })).toBeOnTheScreen()
})

it('opens the full player on tap', async () => {
    loaded()
    await renderWithProviders(<AudioPlayer />)

    expect(screen.getByText('Folge 3')).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole('button', { name: 'now-playing' }))

    expect(router.push).toHaveBeenCalledWith('/player')
})

it('shows when the episode plays on a cast device', async () => {
    loaded()
    useStore.getState().setCastSession({ session_id: 's', state: 'playing', position_secs: 0, volume: 1 } as never)

    await renderWithProviders(<AudioPlayer />)

    expect(screen.getByTestId('icon-cast-connected')).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'pause' })).toBeOnTheScreen()
})
