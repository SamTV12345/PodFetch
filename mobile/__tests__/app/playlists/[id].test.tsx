import { fireEvent, screen } from '@testing-library/react-native'
import { useLocalSearchParams } from 'expo-router'
import PlaylistScreen from '@/app/playlists/[id]'
import { useStore } from '@/store/store'
import { mockApi } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

const PLAYLIST = 'GET /api/v1/playlist/{playlist_id}'

const item = (id: string, podcast_id: string) => ({
    podcastEpisode: anEpisode({ id, episode_id: id, name: `Folge ${id}`, podcast_id }),
    podcastHistoryItem: null,
})
const queued = () => useStore.getState().upNext.map((next) => next.podcastEpisode.episode_id)

beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'p1' })
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        podcastEpisodeRecord: undefined,
        audioPlayer: undefined,
        upNext: [],
    })
    mockApi({
        [PLAYLIST]: { json: { id: 'p1', name: 'Pendeln', items: [item('a', '1'), item('b', '2'), item('a', '1')] } },
        'GET /api/v1/podcasts': {
            json: [aPodcast({ id: '1', name: 'Eins' }), aPodcast({ id: '2', name: 'Zwei' })],
        },
    })
})

it('plays the playlist in its order, each episode with its podcast', async () => {
    await renderWithProviders(<PlaylistScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'play-all' }))

    expect(useStore.getState().podcastEpisodeRecord?.podcast.name).toBe('Eins')
    expect(useStore.getState().upNext.map((next) => next.podcast?.name)).toEqual(['Zwei', 'Eins'])
})

it('goes on from the episode that was tapped', async () => {
    await renderWithProviders(<PlaylistScreen />)
    await screen.findByText('Folge b')

    await fireEvent.press(screen.getAllByRole('button', { name: 'play' })[1])

    expect(useStore.getState().podcastEpisodeRecord?.podcastEpisode.episode_id).toBe('b')
    expect(queued()).toEqual(['a'])
})

it('plays every episode when shuffled', async () => {
    await renderWithProviders(<PlaylistScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'shuffle-play' }))

    const first = useStore.getState().podcastEpisodeRecord?.podcastEpisode.episode_id
    expect([first, ...queued()].sort()).toEqual(['a', 'a', 'b'])
})

it('says when the playlist could not be loaded', async () => {
    mockApi({ [PLAYLIST]: { status: 404, json: {} } })
    await renderWithProviders(<PlaylistScreen />)

    expect(await screen.findByText('load-failed', {}, { timeout: 15_000 })).toBeOnTheScreen()
}, 20_000)
