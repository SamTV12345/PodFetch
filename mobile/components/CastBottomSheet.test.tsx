import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { Alert } from 'react-native'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'
import { CastBottomSheet } from './CastBottomSheet'

const DEVICES = 'GET /api/v1/cast/devices'
const START = 'POST /api/v1/cast/sessions'

const device = (name: string, lastSeenSecondsAgo: number | null, kind = 'chromecast_personal') => ({
    chromecast_uuid: `uuid-${name}`,
    name,
    kind,
    agent_id: 'agent-1',
    last_seen_at: lastSeenSecondsAgo === null ? null : new Date(Date.now() - lastSeenSecondsAgo * 1000).toISOString(),
})

let localPlayer: { pause: jest.Mock }
beforeEach(() => {
    localPlayer = { pause: jest.fn() }
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'basic',
        userApiKey: 'key-1',
        audioPlayer: localPlayer as never,
        isPlaying: true,
        podcastEpisodeRecord: {
            podcastEpisode: anEpisode({
                episode_id: 'ep-1',
                name: 'Folge 1',
                local_url: '/podcasts/folge.mp3',
                image_url: 'https://cdn.example/cover.jpg',
                total_time: 1800,
            }),
            podcast: aPodcast(),
            episode: {} as never,
        },
    })
    useStore.getState().clearCastSession()
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('loads devices only while open', async () => {
    mockApi({ [DEVICES]: { json: [] } })

    await renderWithProviders(<CastBottomSheet visible={false} onClose={jest.fn()} />)

    expect(requestsTo(DEVICES)).toEqual([])
})

it('hands the episode over to the cast device and stops the phone', async () => {
    mockApi({
        [DEVICES]: { json: [device('Wohnzimmer', 10, 'chromecast_shared')] },
        [START]: {
            json: {
                session_id: 's1',
                chromecast_uuid: 'uuid-Wohnzimmer',
                state: 'playing',
                position_secs: 0,
                volume: 1,
            },
        },
    })
    const onClose = jest.fn()
    await renderWithProviders(<CastBottomSheet visible onClose={onClose} />)

    expect(await screen.findByText('online · cast-kind-shared')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('Wohnzimmer'))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(requestsTo(START)[0].body).toEqual({
        chromecast_uuid: 'uuid-Wohnzimmer',
        episode_id: 'ep-1',
        // The cast device fetches the media itself, so it needs the api key in the url.
        url: 'https://pod.example/podcasts/folge.mp3?apiKey=key-1',
        mime: 'audio/mpeg',
        title: 'Folge 1',
        artwork_url: 'https://cdn.example/cover.jpg',
        duration_secs: 1800,
    })
    expect(localPlayer.pause).toHaveBeenCalled()
    expect(useStore.getState()).toMatchObject({
        audioPlayer: undefined,
        isPlaying: false,
        castDeviceName: 'Wohnzimmer',
    })
    expect(useStore.getState().castSession?.session_id).toBe('s1')
})

it('tells the cast device the real format of the episode', async () => {
    useStore.setState((state) => ({
        podcastEpisodeRecord: state.podcastEpisodeRecord && {
            ...state.podcastEpisodeRecord,
            podcastEpisode: { ...state.podcastEpisodeRecord.podcastEpisode, local_url: '/podcasts/folge.m4a' },
        },
    }))
    mockApi({
        [DEVICES]: { json: [device('Lautsprecher', 5, 'mopidy_http')] },
        [START]: {
            json: {
                session_id: 's1',
                chromecast_uuid: 'uuid-Lautsprecher',
                state: 'playing',
                position_secs: 0,
                volume: 1,
            },
        },
    })
    await renderWithProviders(<CastBottomSheet visible onClose={jest.fn()} />)

    expect(await screen.findByText('online · cast-kind-mopidy')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('Lautsprecher'))

    await waitFor(() => expect(requestsTo(START)[0]?.body).toMatchObject({ mime: 'audio/mp4' }))
})

it('does not offer devices whose agent has not been seen for a minute', async () => {
    mockApi({ [DEVICES]: { json: [device('Küche', 120), device('Bad', null)] } })

    await renderWithProviders(<CastBottomSheet visible onClose={jest.fn()} />)

    await screen.findByText('Küche')
    for (const name of ['Küche', 'Bad']) {
        await fireEvent.press(screen.getByText(name))
    }
    expect(screen.getAllByText('offline · cast-kind-personal')).toHaveLength(2)
    expect(requestsTo(START)).toEqual([])
})

it('keeps playing on the phone when casting cannot start', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    mockApi({ [DEVICES]: { json: [device('Wohnzimmer', 5)] }, [START]: { status: 502, json: {} } })
    await renderWithProviders(<CastBottomSheet visible onClose={jest.fn()} />)

    await fireEvent.press(await screen.findByText('Wohnzimmer'))

    await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'cast-start-failed'))
    expect(useStore.getState().audioPlayer).toBe(localPlayer)
    expect(useStore.getState().castSession).toBeNull()
})

it('explains that an agent is needed and can look again', async () => {
    mockApi({ [DEVICES]: { json: [] } })
    await renderWithProviders(<CastBottomSheet visible onClose={jest.fn()} />)

    await fireEvent.press(await screen.findByRole('button', { name: 'refresh' }))

    await waitFor(() => expect(requestsTo(DEVICES)).toHaveLength(2))
    expect(screen.getByText('cast-no-devices')).toBeOnTheScreen()
})
