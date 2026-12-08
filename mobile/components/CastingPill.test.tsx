import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'
import { CastingPill } from './CastingPill'

beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    useStore.getState().clearCastSession()
    mockApi({ 'POST /api/v1/cast/sessions/{session_id}/control': { json: {} } })
})

it('is hidden while nothing is cast', async () => {
    await renderWithProviders(<CastingPill />)

    expect(screen.queryByTestId('icon-cast-connected')).toBeNull()
})

it('shows the device and stops casting', async () => {
    useStore
        .getState()
        .setCastSession({ session_id: 's1', state: 'playing', position_secs: 0, volume: 1 } as never, 'Küche')
    await renderWithProviders(<CastingPill />)
    expect(screen.getByText('cast-casting-on')).toBeOnTheScreen()

    await fireEvent.press(screen.getByRole('button'))

    await waitFor(() => expect(useStore.getState().castSession).toBeNull())
    expect(requestsTo('POST /api/v1/cast/sessions/{session_id}/control')[0].body).toEqual({ cmd: 'stop' })
    expect(screen.queryByTestId('icon-cast-connected')).toBeNull()
})
