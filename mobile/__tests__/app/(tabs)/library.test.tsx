import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router } from 'expo-router'
import LibraryScreen from '@/app/(tabs)/library'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

const PODCASTS = 'GET /api/v1/podcasts'
const OVERVIEW = 'GET /api/v1/podcasts/overview'

beforeEach(() => {
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'none',
        offlineMode: false,
        podcastEpisodeRecord: undefined,
        libraryView: { sort: 'name', showTitles: true },
    })
    mockApi({
        [PODCASTS]: {
            json: [
                aPodcast({ id: 'z', name: 'Zeitsprung' }),
                aPodcast({ id: 'b', name: 'Bits' }),
                aPodcast({ id: 'l', name: 'Lage der Nation' }),
            ],
        },
        [OVERVIEW]: {
            json: [
                { podcastId: 'z', unplayed: 1200, newestEpisode: '2026-03-01T00:00:00Z' },
                { podcastId: 'b', unplayed: 0, newestEpisode: '2026-04-01T00:00:00Z' },
                { podcastId: 'l', unplayed: 7, newestEpisode: '2026-05-01T00:00:00Z' },
            ],
        },
    })
})

const shown = () => screen.getAllByRole('link').map((tile) => tile.props.accessibilityLabel.split(',')[0])

const open = async () => {
    await renderWithProviders(<LibraryScreen />)
    await screen.findByText('999+')
}

it('shows the podcasts with their unplayed episodes and opens one', async () => {
    await open()

    expect(shown()).toEqual(['Bits', 'Lage der Nation', 'Zeitsprung'])
    expect(screen.getByText('7')).toBeOnTheScreen()
    expect(screen.queryByText('0')).toBeNull()

    await fireEvent.press(screen.getByRole('link', { name: 'Lage der Nation, unplayed-count:7' }))
    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/details', params: { id: 'l' } })
})

it('sorts and hides the titles, and remembers both', async () => {
    await open()

    await fireEvent.press(screen.getByRole('button', { name: 'library-view' }))
    await fireEvent.press(screen.getByRole('tab', { name: 'library-sort-unplayed' }))
    expect(shown()).toEqual(['Zeitsprung', 'Lage der Nation', 'Bits'])
    await fireEvent.press(screen.getByRole('tab', { name: 'library-sort-updated' }))
    expect(shown()).toEqual(['Lage der Nation', 'Bits', 'Zeitsprung'])

    await fireEvent(screen.getByLabelText('library-show-titles'), 'valueChange', false)
    expect(screen.queryByText('Bits')).toBeNull()
    expect(screen.getByRole('link', { name: 'Bits' })).toBeOnTheScreen()
    expect(useStore.getState().libraryView).toEqual({ sort: 'updated', showTitles: false })
})

it('finds a podcast, and says when there is none', async () => {
    await open()

    await fireEvent.changeText(screen.getByPlaceholderText('library-search'), 'zeit')
    expect(shown()).toEqual(['Zeitsprung'])

    await fireEvent.changeText(screen.getByPlaceholderText('library-search'), 'xyz')
    expect(screen.getByText('library-no-match')).toBeOnTheScreen()
})

it('works without numbers on a server that does not have them yet', async () => {
    mockApi({ [OVERVIEW]: { status: 404, json: {} } })
    await renderWithProviders(<LibraryScreen />)

    expect(await screen.findByText('Bits')).toBeOnTheScreen()
    await waitFor(() => expect(requestsTo(OVERVIEW).length).toBeGreaterThan(0))
    expect(shown()).toEqual(['Bits', 'Lage der Nation', 'Zeitsprung'])
})

it('asks nothing of the server in offline mode', async () => {
    useStore.setState({ offlineMode: true })
    await renderWithProviders(<LibraryScreen />)

    expect(screen.getByText('library-offline')).toBeOnTheScreen()
    expect(requestsTo(PODCASTS)).toHaveLength(0)
})
