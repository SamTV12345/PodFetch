import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router } from 'expo-router'
import HomeScreen from '@/app/(tabs)/index'
import { CONTINUE_CARD_WIDTH } from '@/components/PodcastEpisodeCard'
import { offlineDB } from '@/store/offlineStore'
import { useStore } from '@/store/store'
import { mockApi, requests, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

// Give the native scroll view a viewport and content extent before jumping to the last card.
const jumpToEnd = async (row: Parameters<typeof fireEvent>[0], length: number) => {
    const viewport = { width: 390, height: 200 }
    const contentSize = { width: length, height: 200 }
    await fireEvent(row, 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...viewport } } })
    await fireEvent(row, 'contentSizeChange', length, 200)
    await fireEvent(row, 'scroll', {
        timeStamp: 1234,
        nativeEvent: {
            layoutMeasurement: viewport,
            contentSize,
            contentOffset: { x: length - viewport.width, y: 0 },
        },
    })
}

const timelineItem = (name: string) => ({
    podcast_episode: anEpisode({ episode_id: name, name }),
    podcast: aPodcast(),
    history: null,
})

const server = (overrides: Record<string, unknown> = {}) =>
    mockApi({
        'GET /api/v1/sys/config': { json: { basicAuth: true, oidcConfigured: false } },
        'GET /api/v1/podcasts': { json: [aPodcast({ id: '1', name: 'Lage der Nation' })] },
        'GET /api/v1/podcasts/episode/lastwatched': {
            json: [
                {
                    podcastEpisode: anEpisode({ episode_id: 'half', name: 'Halb gehört', total_time: 1000 }),
                    podcast: aPodcast(),
                    episode: { position: 500, total: 1000 },
                },
                {
                    podcastEpisode: anEpisode({ episode_id: 'done', name: 'Fertig gehört', total_time: 1000 }),
                    podcast: aPodcast(),
                    episode: { position: 1000, total: 1000 },
                },
            ],
        },
        'GET /api/v1/podcasts/timeline': {
            json: { totalElements: 12, data: Array.from({ length: 12 }, (_, i) => timelineItem(`Neu ${i + 1}`)) },
        },
        ...overrides,
    })

beforeEach(() => {
    jest.spyOn(Date.prototype, 'getHours').mockReturnValue(9)
    useStore.setState({
        serverUrl: 'https://pod.example',
        offlineMode: false,
        authType: 'basic',
        basicAuthUsername: 'anna',
        basicAuthPassword: 'geheim',
        userProfile: null,
    })
})

afterEach(() => jest.restoreAllMocks())

it('greets the user and shows what to continue, what is new and the podcasts', async () => {
    server()

    const { container } = await renderWithProviders(<HomeScreen />)

    expect(screen.getByRole('header', { name: 'greeting-morning' })).toBeOnTheScreen()
    expect(await screen.findByText('Halb gehört')).toBeOnTheScreen()
    // Finished episodes are not offered to continue.
    expect(screen.queryByText('Fertig gehört')).toBeNull()
    expect(await screen.findByText('Lage der Nation')).toBeOnTheScreen()
    // An offscreen entry should appear only after a scroll. Keep the 10-item cap.
    expect(await screen.findByText('Neu 1')).toBeOnTheScreen()
    expect(screen.queryByText('Neu 10')).toBeNull()
    const rows = container.queryAll((node) => node.type === 'RCTScrollView' && node.props.horizontal === true)
    await jumpToEnd(rows[1], 10 * 158 + 22)
    expect(await screen.findByText('Neu 10')).toBeOnTheScreen()
    expect(screen.queryByText('Neu 11')).toBeNull()
})

it('loads more started episodes when the end of the shelf comes near', async () => {
    const started = Array.from({ length: 25 }, (_, i) => ({
        podcastEpisode: anEpisode({ episode_id: `s${i + 1}`, name: `Angefangen ${i + 1}`, total_time: 1000 }),
        podcast: aPodcast(),
        episode: { position: 500, total: 1000, timestamp: `2026-05-01T12:00:${59 - i}` },
    }))
    server({
        'GET /api/v1/podcasts/episode/lastwatched': (request: { url: string }) => {
            const before = new URL(request.url).searchParams.get('lastTimestamp')
            return { json: before ? started.slice(20) : started.slice(0, 20) }
        },
    })
    const { container } = await renderWithProviders(<HomeScreen />)
    await screen.findByText('Angefangen 1')

    const rows = container.queryAll((node) => node.type === 'RCTScrollView' && node.props.horizontal === true)
    await jumpToEnd(rows[0], 20 * (CONTINUE_CARD_WIDTH + 14) + 22)

    await waitFor(() => expect(requestsTo('GET /api/v1/podcasts/episode/lastwatched')).toHaveLength(2))
    const [first, second] = requestsTo('GET /api/v1/podcasts/episode/lastwatched').map(
        (r) => new URL(r.url).searchParams,
    )
    expect(Object.fromEntries(first)).toEqual({ inProgress: 'true', limit: '20' })
    expect(second.get('lastTimestamp')).toBe('2026-05-01T12:00:40')
})

it('invites to add a podcast when there are none', async () => {
    server({ 'GET /api/v1/podcasts': { json: [] } })

    await renderWithProviders(<HomeScreen />)

    expect(await screen.findByText('no-podcasts-title')).toBeOnTheScreen()
})

it('asks to log in when the server started to require it', async () => {
    useStore.setState({ authType: 'none', basicAuthUsername: null, basicAuthPassword: null })
    server()

    await renderWithProviders(<HomeScreen />)

    await fireEvent.press(await screen.findByText('auth-required-banner-title'))

    expect(router.replace).toHaveBeenCalledWith('/server-setup')
    expect(useStore.getState()).toMatchObject({ serverUrl: null, authType: 'none' })
})

it('asks to log in again when the server rejects the stored login', async () => {
    server({ 'GET /api/v1/podcasts': { status: 401, json: { error: 'Unauthorized' } } })

    await renderWithProviders(<HomeScreen />)

    expect(await screen.findByText('auth-required-banner-title')).toBeOnTheScreen()
})

it('reports a server that cannot be reached', async () => {
    server({ 'GET /api/v1/sys/config': { status: 502, json: {} } })

    await renderWithProviders(<HomeScreen />)

    expect(await screen.findByText('connection-error-title')).toBeOnTheScreen()
})

it('reloads everything when pulled down', async () => {
    server()
    const { container } = await renderWithProviders(<HomeScreen />)
    await screen.findByText('Lage der Nation')
    requests.length = 0

    const [refreshControl] = container.queryAll((node) => node.type === 'RCTRefreshControl')
    await fireEvent(refreshControl, 'refresh')

    await waitFor(() =>
        expect(requests.map((r) => r.path).sort()).toEqual([
            '/api/v1/podcasts',
            '/api/v1/podcasts/episode/lastwatched',
            '/api/v1/podcasts/timeline',
        ]),
    )
})

describe('offline mode', () => {
    beforeEach(() => useStore.setState({ offlineMode: true }))

    it('lists the downloads and talks to no server', async () => {
        await offlineDB.saveDownloadedEpisode({
            episodeId: 'e1',
            podcastId: 'pod-1',
            name: 'Für unterwegs',
            localPath: 'file:///documents/episodes/e1.mp3',
            originalUrl: '',
            imageUrl: '',
            totalTime: 100,
            downloadedAt: '2026-01-01T00:00:00Z',
            fileSize: 10,
            podcastName: 'Der Podcast',
            podcastImageUrl: '',
        })

        await renderWithProviders(<HomeScreen />)

        await fireEvent.press(await screen.findByText('Für unterwegs'))
        expect(router.push).toHaveBeenCalledWith('/episodes/e1')
        expect(requests).toEqual([])
    })

    it('offers to go online without downloads', async () => {
        await renderWithProviders(<HomeScreen />)

        await fireEvent.press(await screen.findByRole('button', { name: 'disable-offline-mode' }))

        expect(useStore.getState().offlineMode).toBe(false)
    })
})

it('loads a limited set of covers and keeps all 105 shows reachable', async () => {
    const shows = Array.from({ length: 105 }, (_, i) => aPodcast({ id: String(i + 1), name: `Show ${i + 1}` }))
    server({ 'GET /api/v1/podcasts': { json: shows } })
    const { container } = await renderWithProviders(<HomeScreen />)
    expect(await screen.findByText('Show 1')).toBeOnTheScreen()
    expect(await screen.findByText('Neu 1')).toBeOnTheScreen()
    expect(screen.queryAllByText(/^Show [0-9]+$/).length).toBeLessThanOrEqual(8)
    expect(screen.queryByText('Show 105')).toBeNull()
    const rows = container.queryAll((node) => node.type === 'RCTScrollView' && node.props.horizontal === true)
    await jumpToEnd(rows[2], 105 * 142 + 22)
    const last = await screen.findByText('Show 105')
    await fireEvent.press(last)
    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/details', params: { id: '105' } })
})
