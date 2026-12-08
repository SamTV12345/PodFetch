import { act, renderHook, waitFor } from '@testing-library/react-native'
import { Alert } from 'react-native'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { queryWrapper } from '@/test/render'
import { useCastControls, useCastSessionPolling } from './useCastSession'

const STATUS = 'GET /api/v1/cast/sessions/{session_id}'
const CONTROL = 'POST /api/v1/cast/sessions/{session_id}/control'

const session = { session_id: 's1', chromecast_uuid: 'cc', state: 'playing', position_secs: 0, volume: 1 } as const

beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    useStore.getState().setCastSession(session as never, 'Wohnzimmer')
    jest.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
    useStore.getState().clearCastSession()
    jest.useRealTimers()
    jest.restoreAllMocks()
})

describe('useCastSessionPolling', () => {
    it('polls the session every two seconds and keeps the status current', async () => {
        jest.useFakeTimers()
        let position = 10
        mockApi({
            [STATUS]: () => ({ json: { session_id: 's1', state: 'playing', position_secs: position++, volume: 1 } }),
        })

        await renderHook(() => useCastSessionPolling(), { wrapper: queryWrapper() })
        await waitFor(() => expect(useStore.getState().castStatus?.position_secs).toBe(10))

        await act(() => jest.advanceTimersByTimeAsync(2000))

        await waitFor(() => expect(useStore.getState().castStatus?.position_secs).toBe(11))
        expect(requestsTo(STATUS)).toHaveLength(2)
        expect(requestsTo(STATUS)[0].path).toBe('/api/v1/cast/sessions/s1')
    })

    it('ends the session when the device stopped playing', async () => {
        mockApi({ [STATUS]: { json: { session_id: 's1', state: 'stopped', position_secs: 0, volume: 1 } } })

        await renderHook(() => useCastSessionPolling(), { wrapper: queryWrapper() })

        await waitFor(() => expect(useStore.getState().castSession).toBeNull())
        expect(useStore.getState().castDeviceName).toBeNull()
    })

    it('ends the session when the server no longer knows it', async () => {
        mockApi({ [STATUS]: { status: 404, json: { error: 'not found' } } })

        await renderHook(() => useCastSessionPolling(), { wrapper: queryWrapper() })

        await waitFor(() => expect(useStore.getState().castSession).toBeNull())
    })

    it('does not poll without a session', async () => {
        useStore.getState().clearCastSession()

        await renderHook(() => useCastSessionPolling(), { wrapper: queryWrapper() })
        await act(async () => {})

        expect(requestsTo(STATUS)).toEqual([])
    })
})

describe('useCastControls', () => {
    it('sends commands to the active session', async () => {
        mockApi({ [CONTROL]: { json: {} } })
        const { result } = await renderHook(() => useCastControls(), { wrapper: queryWrapper() })

        let sent: boolean | undefined
        await act(async () => {
            sent = await result.current.sendCommand({ cmd: 'pause' } as never)
        })

        expect(sent).toBe(true)
        const [request] = requestsTo(CONTROL)
        expect(request.path).toBe('/api/v1/cast/sessions/s1/control')
        expect(request.body).toEqual({ cmd: 'pause' })
    })

    it('tells the user when the agent cannot do that yet', async () => {
        const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
        mockApi({ [CONTROL]: { status: 501, json: { error: 'unsupported' } } })
        const { result } = await renderHook(() => useCastControls(), { wrapper: queryWrapper() })

        let sent: boolean | undefined
        await act(async () => {
            sent = await result.current.sendCommand({ cmd: 'seek', position_secs: 5 } as never)
        })

        expect(sent).toBe(false)
        expect(alert).toHaveBeenCalledWith('cast-control-unavailable-title', 'cast-control-unavailable-message')
    })

    it('stops casting and forgets the session', async () => {
        mockApi({ [CONTROL]: { json: {} } })
        const { result } = await renderHook(() => useCastControls(), { wrapper: queryWrapper() })

        await act(() => result.current.stopCasting())

        expect(requestsTo(CONTROL)[0].body).toEqual({ cmd: 'stop' })
        expect(useStore.getState().castSession).toBeNull()
    })

    it('does nothing without a session', async () => {
        useStore.getState().clearCastSession()
        const { result } = await renderHook(() => useCastControls(), { wrapper: queryWrapper() })

        let sent: boolean | undefined
        await act(async () => {
            sent = await result.current.sendCommand({ cmd: 'play' } as never)
        })

        expect(sent).toBe(false)
        expect(requestsTo(CONTROL)).toEqual([])
    })
})
