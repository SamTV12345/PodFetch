import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Share } from 'react-native'
import PodcastDetailScreen from '@/app/podcasts/[id]/details'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

// Translations show their parameters here, so the shared text can be checked.
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) =>
            options && Object.keys(options).length > 0 ? `${key} ${JSON.stringify(options)}` : key,
        i18n: { language: 'en' },
    }),
}))

const PODCAST = 'GET /api/v1/podcasts/42'
const EPISODES = 'GET /api/v1/podcasts/42/episodes'

const episodeWithHistory = (id: string, name: string, history: object | null = null) => ({
    podcastEpisode: anEpisode({ id, episode_id: id, name, total_time: 3600 }),
    podcastHistoryItem: history,
})

let favored = false
const server = (episodes: object[] = [episodeWithHistory('new', 'Neueste'), episodeWithHistory('old', 'Ältere')]) =>
    mockApi({
        [PODCAST]: () => ({
            json: aPodcast({
                id: '42',
                name: 'Lage der Nation',
                author: 'Philip & Ulf',
                keywords: 'Politik, Recht, Politik',
                rssfeed: 'https://feed.example/lage.xml',
                favorites: favored,
                tags: [{ id: 't1', name: 'Nachrichten' }] as never,
            }),
        }),
        [EPISODES]: { json: episodes },
        'PUT /api/v1/podcasts/favored': ({ body }) => {
            favored = (body as { favored: boolean }).favored
            return { json: {} }
        },
    })

beforeEach(() => {
    favored = false
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: '42' })
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none', podcastEpisodeRecord: undefined })
})

afterEach(() => jest.restoreAllMocks())

it('shows the podcast with author, distinct keywords, tags and episodes', async () => {
    server()

    await renderWithProviders(<PodcastDetailScreen />)

    expect(await screen.findByText('Lage der Nation')).toBeOnTheScreen()
    expect(screen.getByText('Philip & Ulf · Politik · Recht')).toBeOnTheScreen()
    expect(screen.getByText('Nachrichten')).toBeOnTheScreen()
    expect(await screen.findByText('Neueste')).toBeOnTheScreen()
    expect(screen.getByText('Ältere')).toBeOnTheScreen()
})

it('plays the latest episode from where it was left', async () => {
    server([episodeWithHistory('new', 'Neueste', { position: 300, total: 3600 })])
    await renderWithProviders(<PodcastDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'play-latest' }))

    const record = useStore.getState().podcastEpisodeRecord
    expect(record?.podcastEpisode.episode_id).toBe('new')
    expect(record?.podcast.name).toBe('Lage der Nation')
    expect(record?.episode.position).toBe(300)
})

it('queues the rest of the list behind the played episode', async () => {
    server([episodeWithHistory('c', 'C'), episodeWithHistory('b', 'B'), episodeWithHistory('a', 'A')])
    await renderWithProviders(<PodcastDetailScreen />)
    await screen.findByText('B')

    await fireEvent.press(screen.getAllByRole('button', { name: 'play' })[1])

    const { podcastEpisodeRecord, upNext } = useStore.getState()
    expect(podcastEpisodeRecord?.podcastEpisode.episode_id).toBe('b')
    expect(upNext.map((item) => [item.podcastEpisode.episode_id, item.podcast?.name])).toEqual([
        ['a', 'Lage der Nation'],
    ])
})

it('cannot play anything without episodes', async () => {
    server([])

    await renderWithProviders(<PodcastDetailScreen />)

    expect(await screen.findByText('no-episodes')).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'play-latest' })).toBeDisabled()
})

it('marks the podcast as favorite', async () => {
    server()
    await renderWithProviders(<PodcastDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'add-to-favorites' }))

    expect(await screen.findByRole('button', { name: 'remove-from-favorites' })).toBeOnTheScreen()
    expect(requestsTo('PUT /api/v1/podcasts/favored')[0].body).toEqual({ id: '42', favored: true })
})

it('shows the favorite at once and takes it back when saving fails', async () => {
    server()
    mockApi({ 'PUT /api/v1/podcasts/favored': { status: 500, json: {} } })
    jest.spyOn(console, 'error').mockImplementation(() => {})
    await renderWithProviders(<PodcastDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'add-to-favorites' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'add-to-favorites' })).toBeOnTheScreen())
    expect(requestsTo('PUT /api/v1/podcasts/favored')).toHaveLength(1)
})

it('shares the podcast with its name and feed', async () => {
    server()
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' })
    await renderWithProviders(<PodcastDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'share' }))

    expect(share).toHaveBeenCalledWith({
        message: `share-podcast ${JSON.stringify({ podcast: 'Lage der Nation', url: 'https://feed.example/lage.xml' })}`,
    })
})

it('opens the about page', async () => {
    server()
    await renderWithProviders(<PodcastDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'about' }))

    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/info', params: { id: '42' } })
})

describe('an episode row', () => {
    it('toggles the episode that is already loaded instead of restarting it', async () => {
        server()
        const audio = { play: jest.fn(), pause: jest.fn() }
        await renderWithProviders(<PodcastDetailScreen />)
        const [playNewest] = await screen.findAllByRole('button', { name: 'play' })
        await fireEvent.press(playNewest)
        useStore.setState({ audioPlayer: audio as never, isPlaying: true })

        await fireEvent.press(await screen.findByRole('button', { name: 'pause' }))

        expect(audio.pause).toHaveBeenCalled()
        expect(useStore.getState().podcastEpisodeRecord?.podcastEpisode.episode_id).toBe('new')
    })

    it('shows how much is left, or that it was played', async () => {
        server([
            episodeWithHistory('half', 'Halb', { position: 1800, total: 3600 }),
            episodeWithHistory('done', 'Fertig', { position: 3600, total: 3600 }),
        ])

        await renderWithProviders(<PodcastDetailScreen />)

        await waitFor(() => expect(screen.getByText(/minutes-remaining-short \{"minutes":30\}/)).toBeOnTheScreen())
        expect(screen.getByText(/· played$/)).toBeOnTheScreen()
    })
})

it('lets an admin, and nobody else, open the episode length and download settings', async () => {
    server()
    useStore.setState({ userProfile: { role: 'admin' } as never })
    const { unmount } = await renderWithProviders(<PodcastDetailScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'episode-length' }))
    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/duration', params: { id: '42' } })
    await fireEvent.press(screen.getByRole('button', { name: 'download-quality' }))
    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/download', params: { id: '42' } })

    unmount()
    useStore.setState({ userProfile: { role: 'user' } as never })
    await renderWithProviders(<PodcastDetailScreen />)
    expect(await screen.findByText('Lage der Nation')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'episode-length' })).not.toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'download-quality' })).not.toBeOnTheScreen()
})
