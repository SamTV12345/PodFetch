import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { Alert, type AlertButton, Dimensions } from 'react-native'
import QueueScreen from '@/app/(tabs)/queue'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

const LIST = 'GET /api/v1/episodes/waiting-list'
const ORDER = 'PUT /api/v1/episodes/waiting-list'
const CLEAR = 'POST /api/v1/episodes/waiting-list/clear'
const TRIAGE = 'PUT /api/v1/episodes/{id}/triage'

const item = (id: string, minutes: number, day: number) => ({
    podcastEpisode: anEpisode({
        id,
        episode_id: id,
        name: `Folge ${id}`,
        podcast_id: 'pod',
        total_time: minutes * 60,
        date_of_recording: `2026-03-0${day}T00:00:00Z`,
    }),
    podcastHistoryItem: null,
})

// A small server that keeps the order.
let waiting: ReturnType<typeof item>[] = []

beforeEach(() => {
    waiting = [item('a', 60, 1), item('b', 10, 3), item('c', 30, 2)]
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        offlineMode: false,
        podcastEpisodeRecord: undefined,
        upNext: [],
    })
    mockApi({
        [LIST]: () => ({ json: waiting }),
        'GET /api/v1/podcasts': { json: [aPodcast({ id: 'pod', name: 'Lage der Nation' })] },
        [ORDER]: ({ body }) => {
            const { episodeIds } = body as { episodeIds: string[] }
            waiting = episodeIds.map((id) => waiting.find((entry) => entry.podcastEpisode.id === id)!)
            return {}
        },
        [CLEAR]: () => {
            waiting = []
            return { json: { dismissed: 3 } }
        },
        [TRIAGE]: ({ path }) => {
            waiting = waiting.filter((entry) => entry.podcastEpisode.id !== path.split('/').at(-2))
            return {}
        },
    })
})

afterEach(() => jest.restoreAllMocks())

const shown = () => screen.getAllByText(/^Folge [abc]$/).map((name) => name.props.children)
const grip = (id: string) => screen.getByLabelText(`change-order: Folge ${id}`)
const orders = () => requestsTo(ORDER).map((request) => (request.body as { episodeIds: string[] }).episodeIds)
const rowHeight = () => Math.round(32 + 61 * Dimensions.get('window').fontScale)
const at = (pageY: number) => ({ nativeEvent: { pageY } })

const open = async () => {
    await renderWithProviders(<QueueScreen />)
    await screen.findByText('Folge a')
}

it('shows how many episodes wait and how long they take', async () => {
    await open()

    expect(shown()).toEqual(['Folge a', 'Folge b', 'Folge c'])
    expect(screen.getByText('episode-count:3 · hours-minutes-left')).toBeOnTheScreen()
})

it('moves an episode to where it is dropped', async () => {
    await open()

    // The same grip throughout: a row that mounts anew would lose the finger.
    const held = grip('a')
    await fireEvent(held, 'responderGrant', at(300))
    await fireEvent(held, 'responderMove', at(300 + rowHeight()))
    await fireEvent(held, 'responderMove', at(300 + 2 * rowHeight()))
    expect(orders()).toEqual([])
    await fireEvent(held, 'responderRelease', at(300 + 2 * rowHeight()))

    await waitFor(() => expect(shown()).toEqual(['Folge b', 'Folge c', 'Folge a']))
    await waitFor(() => expect(orders()).toEqual([['b', 'c', 'a']]))
})

it('leaves the order alone when the finger comes back or the gesture is taken away', async () => {
    await open()

    await fireEvent(grip('c'), 'responderGrant', at(300))
    await fireEvent(grip('c'), 'responderMove', at(300 - rowHeight()))
    await fireEvent(grip('c'), 'responderMove', at(302))
    await fireEvent(grip('c'), 'responderRelease', at(302))
    await fireEvent(grip('c'), 'responderGrant', at(300))
    await fireEvent(grip('c'), 'responderMove', at(300 - rowHeight()))
    await fireEvent(grip('c'), 'responderTerminate', at(300))

    expect(shown()).toEqual(['Folge a', 'Folge b', 'Folge c'])
    expect(orders()).toEqual([])
})

it('can be put in order without dragging', async () => {
    await open()
    expect(grip('a').props.accessibilityActions).toEqual([{ name: 'down', label: 'move-down' }])

    await fireEvent(grip('c'), 'accessibilityAction', { nativeEvent: { actionName: 'up' } })
    await waitFor(() => expect(shown()).toEqual(['Folge a', 'Folge c', 'Folge b']))

    await fireEvent.press(screen.getByRole('button', { name: 'more' }))
    await fireEvent.press(screen.getByRole('button', { name: 'sort-shortest' }))
    await waitFor(() => expect(shown()).toEqual(['Folge b', 'Folge c', 'Folge a']))
    await waitFor(() =>
        expect(orders()).toEqual([
            ['a', 'c', 'b'],
            ['b', 'c', 'a'],
        ]),
    )
})

it('goes back to the stored order when the new one could not be saved', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    mockApi({ [ORDER]: { status: 500, json: {} } })
    await open()

    await fireEvent(grip('c'), 'accessibilityAction', { nativeEvent: { actionName: 'up' } })

    await waitFor(() => expect(alert).toHaveBeenCalledWith('triage-failed'))
    await waitFor(() => expect(shown()).toEqual(['Folge a', 'Folge b', 'Folge c']))
})

it('plays on down the list from the episode that was tapped', async () => {
    await open()

    await fireEvent.press(screen.getByRole('button', { name: 'play Folge b' }))

    const { podcastEpisodeRecord, upNext } = useStore.getState()
    expect(podcastEpisodeRecord?.podcastEpisode.id).toBe('b')
    expect(podcastEpisodeRecord?.podcast.name).toBe('Lage der Nation')
    expect(upNext.map((next) => next.podcastEpisode.id)).toEqual(['c'])
})

it('takes episodes off the list, one by one or all after asking', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    await open()

    await fireEvent.press(screen.getAllByRole('button', { name: 'triage-archive' })[0])
    await waitFor(() => expect(shown()).toEqual(['Folge b', 'Folge c']))
    expect(requestsTo(TRIAGE).map((r) => [r.path, r.body])).toEqual([
        ['/api/v1/episodes/a/triage', { status: 'archived' }],
    ])

    await fireEvent.press(screen.getByRole('button', { name: 'more' }))
    await fireEvent.press(screen.getByRole('button', { name: 'clear-waiting-list' }))
    expect(requestsTo(CLEAR)).toHaveLength(0)
    await act(() => (alert.mock.calls[0][2] as AlertButton[])[1].onPress?.())
    expect(await screen.findByText('waiting-list-empty')).toBeOnTheScreen()
})

it('asks nothing of the server in offline mode', async () => {
    useStore.setState({ offlineMode: true })
    await renderWithProviders(<QueueScreen />)

    expect(screen.getByText('waiting-list-offline')).toBeOnTheScreen()
    expect(requestsTo(LIST)).toHaveLength(0)
})
