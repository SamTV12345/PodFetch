import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { Alert, type AlertButton } from 'react-native'
import ManagePodcastsScreen from '@/app/managePodcasts'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

jest.mock('react-native-webview', () => ({ WebView: () => null }))

const answerAlert = async (alert: jest.SpyInstance, label: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[]
    await act(async () => {
        await buttons.find((button) => button.text === label)?.onPress?.()
    })
}

let alert: jest.SpyInstance
beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('lists the podcasts with author and each keyword once', async () => {
    mockApi({
        'GET /api/v1/podcasts': {
            json: [
                aPodcast({
                    id: '1',
                    name: 'Lage der Nation',
                    author: 'Philip & Ulf',
                    keywords: 'Politik, Recht,Politik, ',
                }),
            ],
        },
    })

    await renderWithProviders(<ManagePodcastsScreen />)

    expect(await screen.findByText('Lage der Nation')).toBeOnTheScreen()
    expect(screen.getByText('Philip & Ulf')).toBeOnTheScreen()
    expect(screen.getAllByText('Politik')).toHaveLength(1)
    expect(screen.getByText('Recht')).toBeOnTheScreen()
    expect(screen.getByText('podcasts-count:1')).toBeOnTheScreen()
})

it('shows an empty state without podcasts', async () => {
    mockApi({ 'GET /api/v1/podcasts': { json: [] } })

    await renderWithProviders(<ManagePodcastsScreen />)

    expect(await screen.findByText('no-podcasts-title')).toBeOnTheScreen()
})

it('deletes a podcast after asking, but keeps its files', async () => {
    let podcasts = [aPodcast({ id: '1', name: 'Bleibt' }), aPodcast({ id: '2', name: 'Geht' })]
    mockApi({
        'GET /api/v1/podcasts': () => ({ json: podcasts }),
        'DELETE /api/v1/podcasts/{id}': ({ path }) => {
            podcasts = podcasts.filter((p) => !path.endsWith(`/${p.id}`))
            return { json: {} }
        },
    })
    await renderWithProviders(<ManagePodcastsScreen />)
    const [, second] = await screen.findAllByRole('button', { name: 'delete' })

    await fireEvent.press(second)
    expect(alert).toHaveBeenCalledWith('podcast-delete-title', 'podcast-delete-message', expect.any(Array))
    await answerAlert(alert, 'delete')

    await waitFor(() => expect(screen.queryByText('Geht')).toBeNull())
    const [request] = requestsTo('DELETE /api/v1/podcasts/{id}')
    expect(request.path).toBe('/api/v1/podcasts/2')
    expect(request.body).toEqual({ delete_files: false })
})

it('tells the user when deleting failed', async () => {
    mockApi({
        'GET /api/v1/podcasts': { json: [aPodcast({ id: '1', name: 'Bleibt' })] },
        'DELETE /api/v1/podcasts/{id}': { status: 500, json: {} },
    })
    await renderWithProviders(<ManagePodcastsScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'delete' }))
    await answerAlert(alert, 'delete')

    await waitFor(() => expect(alert).toHaveBeenLastCalledWith('error', 'podcast-delete-failed'))
    expect(screen.getByText('Bleibt')).toBeOnTheScreen()
})
