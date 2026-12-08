import { screen } from '@testing-library/react-native'
import { useLocalSearchParams } from 'expo-router'
import PodcastInfoScreen from '@/app/podcasts/[id]/info'
import { useStore } from '@/store/store'
import { mockApi } from '@/test/api'
import { aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

const mockWebView = jest.fn((_props: { source: { html: string } }) => null)
jest.mock('react-native-webview', () => (props: { source: { html: string } }) => mockWebView(props))

beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: '42' })
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    mockWebView.mockClear()
})

it('shows author and the summary as themed HTML', async () => {
    mockApi({
        'GET /api/v1/podcasts/42': {
            json: aPodcast({
                id: '42',
                name: 'Lage der Nation',
                author: 'Philip & Ulf',
                summary: '<p>Politik <b>erklärt</b></p>',
            }),
        },
    })

    await renderWithProviders(<PodcastInfoScreen />)

    expect(await screen.findByText('Philip & Ulf')).toBeOnTheScreen()
    expect(mockWebView.mock.calls.at(-1)?.[0].source.html).toContain('<p>Politik <b>erklärt</b></p>')
})

it('does not render an empty summary', async () => {
    mockApi({ 'GET /api/v1/podcasts/42': { json: aPodcast({ id: '42', summary: null }) } })

    await renderWithProviders(<PodcastInfoScreen />)

    expect(await screen.findByRole('header', { name: 'about' })).toBeOnTheScreen()
    expect(mockWebView).not.toHaveBeenCalled()
})
