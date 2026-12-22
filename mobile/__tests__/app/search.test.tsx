import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router } from 'expo-router'
import SearchScreen from '@/app/search'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

const EPISODES = 'GET /api/v1/podcasts/{podcast}/query'
const TRANSCRIPTS = 'GET /api/v1/transcripts/search'
const HISTORY = 'GET /api/v1/podcasts/episode/{id}'

const episode = anEpisode({ id: 'e1', episode_id: 'ep-1', name: 'Hacker im Rathaus', podcast_id: 'pod' })
const hit = { transcriptId: 't', startMs: 95_000, snippet: 'es war <b>Ransomware</b>, sagt er', rank: 1 }

beforeEach(() => {
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        podcastEpisodeRecord: undefined,
        audioPlayer: undefined,
    })
    mockApi({
        'GET /api/v1/podcasts': {
            json: [aPodcast({ id: 'pod', name: 'Ransom Radio' }), aPodcast({ id: 'x', name: 'Anderes', author: '' })],
        },
        [EPISODES]: { json: [] },
        [TRANSCRIPTS]: { json: [] },
        [HISTORY]: { status: 404, json: {} },
    })
})

const search = async (text: string) => {
    await renderWithProviders(<SearchScreen />)
    await fireEvent.changeText(screen.getByLabelText('search-everything'), text)
}

it('asks the server only once typing pauses', async () => {
    await search('r')
    await fireEvent.changeText(screen.getByLabelText('search-everything'), 'ran')

    await waitFor(() => expect(requestsTo(TRANSCRIPTS)).toHaveLength(1))
    expect(new URL(requestsTo(TRANSCRIPTS)[0].url).searchParams.get('q')).toBe('ran')
    expect(requestsTo(EPISODES)[0].path).toBe('/api/v1/podcasts/ran/query')
})

it('finds a subscription and opens it', async () => {
    await search('ransom')

    await fireEvent.press(await screen.findByRole('button', { name: 'Ransom Radio' }))

    expect(screen.queryByText('Anderes')).toBeNull()
    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/details', params: { id: 'pod' } })
})

it('plays an episode from where it was left', async () => {
    mockApi({ [EPISODES]: { json: [episode] }, [HISTORY]: { json: { position: 300, total: 1800 } } })
    await search('hacker')

    await fireEvent.press(await screen.findByRole('button', { name: 'play Hacker im Rathaus' }))

    await waitFor(() => expect(useStore.getState().podcastEpisodeRecord?.episode.position).toBe(300))
    expect(useStore.getState().podcastEpisodeRecord?.podcast.name).toBe('Ransom Radio')
})

it('plays from the moment the words were said', async () => {
    mockApi({ [TRANSCRIPTS]: { json: [{ episodeId: 'e1', episode, hits: [hit] }] } })
    await search('ransomware')

    expect(await screen.findByText('Ransomware')).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole('button', { name: 'search-play-at' }))

    await waitFor(() => expect(useStore.getState().podcastEpisodeRecord?.episode.position).toBe(95))
})

it('jumps within the episode that is already loaded', async () => {
    mockApi({ [TRANSCRIPTS]: { json: [{ episodeId: 'e1', episode, hits: [hit] }] } })
    const player = { seekTo: jest.fn(), play: jest.fn(), pause: jest.fn() }
    const record = { podcastEpisode: episode, podcast: aPodcast(), episode: { position: 0 } }
    useStore.setState({ podcastEpisodeRecord: record as never, audioPlayer: player as never })
    await search('ransomware')

    await fireEvent.press(await screen.findByRole('button', { name: 'search-play-at' }))

    expect(player.seekTo).toHaveBeenCalledWith(95)
    expect(player.play).toHaveBeenCalled()
    expect(useStore.getState().podcastEpisodeRecord).toBe(record)
})

it('says when nothing was found', async () => {
    await search('gibtsnicht')

    expect(await screen.findByText('search-nothing')).toBeOnTheScreen()
})
