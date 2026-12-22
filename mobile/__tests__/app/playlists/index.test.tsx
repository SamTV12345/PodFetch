import { fireEvent, screen } from '@testing-library/react-native'
import { router } from 'expo-router'
import PlaylistsScreen from '@/app/playlists/index'
import { useStore } from '@/store/store'
import { mockApi } from '@/test/api'
import { anEpisode } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

const LIST = 'GET /api/v1/playlist'

beforeEach(() => useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' }))

it('lists the playlists and opens one', async () => {
    mockApi({ [LIST]: { json: [{ id: 'p1', name: 'Pendeln', items: [{ podcastEpisode: anEpisode() }] }] } })
    await renderWithProviders(<PlaylistsScreen />)

    expect(await screen.findByText('episode-count:1')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('Pendeln'))

    expect(router.push).toHaveBeenCalledWith({ pathname: '/playlists/[id]', params: { id: 'p1' } })
})

it('says where playlists come from when there are none', async () => {
    mockApi({ [LIST]: { json: [] } })
    await renderWithProviders(<PlaylistsScreen />)

    expect(await screen.findByText('playlists-create-hint')).toBeOnTheScreen()
})
