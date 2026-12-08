import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { Alert } from 'react-native'
import CastDevicesScreen from '@/app/cast-devices'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }))

const DEVICES = 'GET /api/v1/cast/devices'
const DISCOVER = 'POST /api/v1/cast/devices/discover'

let alert: jest.SpyInstance
beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'basic', userApiKey: null, userProfile: null })
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('lists the devices with their state and kind', async () => {
    mockApi({
        [DEVICES]: {
            json: [
                {
                    chromecast_uuid: 'a',
                    name: 'Wohnzimmer',
                    kind: 'chromecast_shared',
                    agent_id: 'x',
                    last_seen_at: new Date().toISOString(),
                },
                {
                    chromecast_uuid: 'b',
                    name: 'Küche',
                    kind: 'chromecast_personal',
                    agent_id: null,
                    last_seen_at: null,
                },
            ],
        },
    })

    await renderWithProviders(<CastDevicesScreen />)

    expect(await screen.findByText('Wohnzimmer')).toBeOnTheScreen()
    expect(screen.getByText('online')).toBeOnTheScreen()
    expect(screen.getByText('offline')).toBeOnTheScreen()
    expect(screen.getByText('cast-kind-shared')).toBeOnTheScreen()
    expect(screen.getByText('cast-kind-personal')).toBeOnTheScreen()
})

describe('without devices', () => {
    beforeEach(() => mockApi({ [DEVICES]: { json: [] } }))

    it('copies the api key needed to start an agent', async () => {
        useStore.setState({ userApiKey: 'key-1' })
        await renderWithProviders(<CastDevicesScreen />)

        await fireEvent.press(await screen.findByRole('button', { name: 'cast-copy-api-key' }))

        expect(Clipboard.setStringAsync).toHaveBeenCalledWith('key-1')
    })

    it('points to the settings when the key is not known yet', async () => {
        await renderWithProviders(<CastDevicesScreen />)

        await fireEvent.press(await screen.findByRole('button', { name: 'cast-find-api-key' }))

        expect(router.push).toHaveBeenCalledWith('/(tabs)/settings')
    })
})

describe('discovery', () => {
    it('is only for admins', async () => {
        mockApi({ [DEVICES]: { json: [] } })

        await renderWithProviders(<CastDevicesScreen />)

        await screen.findByText('cast-empty-title')
        expect(screen.queryByRole('button', { name: 'cast-discover' })).toBeNull()
    })

    it('reports how many devices the server found and reloads the list', async () => {
        useStore.setState({ userProfile: { role: 'admin' } as never })
        mockApi({ [DEVICES]: { json: [] }, [DISCOVER]: { json: [{}, {}] } })
        await renderWithProviders(<CastDevicesScreen />)

        await fireEvent.press(await screen.findByRole('button', { name: 'cast-discover' }))

        await waitFor(() => expect(alert).toHaveBeenCalledWith('cast-discover-title', 'cast-discover-message:2'))
        await waitFor(() => expect(requestsTo(DEVICES)).toHaveLength(2))
    })

    it('reports a failed discovery', async () => {
        useStore.setState({ userProfile: { role: 'admin' } as never })
        mockApi({ [DEVICES]: { json: [] }, [DISCOVER]: { status: 500, json: {} } })
        await renderWithProviders(<CastDevicesScreen />)

        await fireEvent.press(await screen.findByRole('button', { name: 'cast-discover' }))

        await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'cast-discover-failed'))
    })
})
