import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'
import { PlayedToggle } from './PlayedToggle'

const PUT = 'PUT /api/v1/podcasts/episode/{id}/played'

beforeEach(() => useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' }))

it('marks an unplayed episode as played on the server', async () => {
    mockApi({ [PUT]: { json: { changed: true } } })
    await renderWithProviders(<PlayedToggle episodeId="ep-1" played={false} />)

    await fireEvent.press(screen.getByRole('button', { name: 'mark-played' }))

    await waitFor(() => expect(requestsTo(PUT)).toHaveLength(1))
    expect(requestsTo(PUT)[0].path).toBe('/api/v1/podcasts/episode/ep-1/played')
    expect(requestsTo(PUT)[0].body).toEqual({ played: true })
})

it('marks a played episode as unplayed again', async () => {
    mockApi({ [PUT]: { json: { changed: true } } })
    await renderWithProviders(<PlayedToggle episodeId="ep-2" played />)

    await fireEvent.press(screen.getByRole('button', { name: 'mark-unplayed' }))

    await waitFor(() => expect(requestsTo(PUT)).toHaveLength(1))
    expect(requestsTo(PUT)[0].body).toEqual({ played: false })
})
