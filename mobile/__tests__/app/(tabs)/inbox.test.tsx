import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { Alert, type AlertButton } from 'react-native'
import InboxScreen from '@/app/(tabs)/inbox'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

const INBOX = 'GET /api/v1/episodes/inbox'
const TRIAGE = 'PUT /api/v1/episodes/{id}/triage'
const CLEAR = 'POST /api/v1/episodes/inbox/clear'

type Item = { podcastEpisode: ReturnType<typeof anEpisode>; podcastHistoryItem: null }
const item = (id: string): Item => ({
    podcastEpisode: anEpisode({ id, episode_id: id, name: `Folge ${id}`, podcast_id: 'pod' }),
    podcastHistoryItem: null,
})

// A small server: a decision takes the episode out of the inbox.
let inbox: Item[] = []

beforeEach(() => {
    inbox = [item('a'), item('b')]
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        offlineMode: false,
        podcastEpisodeRecord: undefined,
    })
    mockApi({
        [INBOX]: () => ({ json: inbox }),
        'GET /api/v1/podcasts': { json: [aPodcast({ id: 'pod', name: 'Lage der Nation' })] },
        [TRIAGE]: ({ path }) => {
            const id = path.split('/').at(-2)
            inbox = inbox.filter((entry) => entry.podcastEpisode.id !== id)
            return {}
        },
        [CLEAR]: () => {
            inbox = []
            return { json: { dismissed: 2 } }
        },
    })
})

afterEach(() => jest.restoreAllMocks())

it('moves an episode to the waiting list', async () => {
    await renderWithProviders(<InboxScreen />)
    await screen.findByText('Folge a')

    await fireEvent.press(screen.getAllByRole('button', { name: 'triage-queue' })[0])
    await waitFor(() => expect(screen.queryByText('Folge a')).toBeNull())
    expect(screen.getByText('Folge b')).toBeOnTheScreen()

    expect(requestsTo(TRIAGE).map((r) => [r.path, r.body])).toEqual([
        ['/api/v1/episodes/a/triage', { status: 'queued' }],
    ])
})

it('plays an episode with the name of its podcast', async () => {
    await renderWithProviders(<InboxScreen />)
    await waitFor(() => expect(screen.getAllByText(/Lage der Nation/)).toHaveLength(2))

    await fireEvent.press(screen.getByRole('button', { name: 'play Folge b' }))

    const record = useStore.getState().podcastEpisodeRecord
    expect(record?.podcastEpisode.episode_id).toBe('b')
    expect(record?.podcast.name).toBe('Lage der Nation')
})

it('clears the inbox only after asking', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    await renderWithProviders(<InboxScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'clear-inbox' }))
    expect(requestsTo(CLEAR)).toHaveLength(0)
    await act(() => (alert.mock.calls[0][2] as AlertButton[])[1].onPress?.())

    expect(await screen.findByText('inbox-empty')).toBeOnTheScreen()
})

it('loads the next page from the date of the last episode', async () => {
    const page = Array.from({ length: 30 }, (_, i) => item(`p${i}`))
    page[29].podcastEpisode.date_of_recording = '2026-02-03T00:00:00Z'
    mockApi({ [INBOX]: ({ url }) => ({ json: url.includes('lastEpisodeDate') ? [item('last')] : page }) })
    await renderWithProviders(<InboxScreen />)
    const row = await screen.findByText('Folge p0')

    await fireEvent(row, 'endReached')

    await waitFor(() => expect(requestsTo(INBOX)).toHaveLength(2))
    expect(new URL(requestsTo(INBOX)[0].url).searchParams.has('lastEpisodeDate')).toBe(false)
    expect(new URL(requestsTo(INBOX)[1].url).searchParams.get('lastEpisodeDate')).toBe('2026-02-03T00:00:00Z')
})

it('says that a decision did not work and keeps the episode', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    mockApi({ [TRIAGE]: { status: 500, json: {} } })
    await renderWithProviders(<InboxScreen />)
    await screen.findByText('Folge a')

    await fireEvent.press(screen.getAllByRole('button', { name: 'triage-dismiss' })[0])

    await waitFor(() => expect(alert).toHaveBeenCalledWith('triage-failed'))
    expect(screen.getByText('Folge a')).toBeOnTheScreen()
})

it('asks nothing of the server in offline mode', async () => {
    useStore.setState({ offlineMode: true })
    await renderWithProviders(<InboxScreen />)

    expect(screen.getByText('inbox-offline')).toBeOnTheScreen()
    expect(requestsTo(INBOX)).toHaveLength(0)
})
