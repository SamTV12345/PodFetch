import { screen, waitFor } from '@testing-library/react-native'
import TabLayout from '@/app/(tabs)/_layout'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'

// The headless tabs need a navigator; here they are plain views.
jest.mock('expo-router/ui', () => {
    const { View } = jest.requireActual('react-native')
    const { createElement } = require('react')
    const plain = (props: object) => createElement(View, props)
    return { Tabs: plain, TabList: plain, TabSlot: () => null, TabTrigger: plain }
})

const COUNT = 'GET /api/v1/episodes/inbox/count'

beforeEach(() =>
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none', podcastEpisodeRecord: undefined }),
)

it('shows how many episodes are in the inbox, at most 99+', async () => {
    mockApi({ [COUNT]: { json: { count: 120 } } })
    await renderWithProviders(<TabLayout />)

    expect(await screen.findByText('99+')).toBeOnTheScreen()
    expect(screen.getByLabelText('inbox-count:120')).toBeOnTheScreen()
})

it('shows no number for an empty inbox', async () => {
    mockApi({ [COUNT]: { json: { count: 0 } } })
    await renderWithProviders(<TabLayout />)

    await waitFor(() => expect(requestsTo(COUNT)).toHaveLength(1))
    expect(screen.getByLabelText('inbox')).toBeOnTheScreen()
    expect(screen.queryByText('0')).toBeNull()
})
