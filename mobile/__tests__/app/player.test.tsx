import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router } from 'expo-router'
import { Share } from 'react-native'
import PlayerScreen from '@/app/player'
import { useSleepTimer } from '@/hooks/useSleepTimer'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { anEpisode, aPodcast } from '@/test/fixtures'
import { renderWithProviders } from '@/test/render'

// expo-audio's status as a state the test moves, like the real player reporting its position.
const mockStatus = {
    initial: { currentTime: 100, duration: 1800, playing: true },
    set: (_: { currentTime: number; duration: number; playing: boolean }) => {},
}
jest.mock('expo-audio', () => ({
    useAudioPlayerStatus: () => {
        const [status, setStatus] = require('react').useState(mockStatus.initial)
        mockStatus.set = setStatus
        return status
    },
}))
jest.mock('react-native-webview', () => () => null)
jest.mock('@react-native-community/slider', () => {
    const { View } = require('react-native')
    return (props: object) => <View testID="seek-slider" {...props} />
})

const CONTROL = 'POST /api/v1/cast/sessions/{session_id}/control'

const player = () => ({ play: jest.fn(), pause: jest.fn(), seekTo: jest.fn() })

const playing = (audioPlayer: ReturnType<typeof player> | undefined = player()) => {
    useStore.setState({
        podcastEpisodeRecord: {
            podcastEpisode: anEpisode({ name: 'Folge 7', total_time: 1800, url: 'https://cdn.example/7.mp3' }),
            podcast: aPodcast({ name: 'Der Podcast' }),
            episode: { position: 0 } as never,
        },
        audioPlayer: audioPlayer as never,
        isPlaying: true,
    })
    return audioPlayer
}

beforeEach(() => {
    mockStatus.initial = { currentTime: 100, duration: 1800, playing: true }
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    useStore.getState().clearCastSession()
})

afterEach(() => jest.restoreAllMocks())

it('says when nothing is selected', async () => {
    useStore.setState({ podcastEpisodeRecord: undefined, audioPlayer: undefined })

    await renderWithProviders(<PlayerScreen />)

    expect(screen.getByText('no-episode-selected')).toBeOnTheScreen()
})

it('shows the episode with elapsed and remaining time', async () => {
    playing()

    await renderWithProviders(<PlayerScreen />)

    expect(screen.getByText('Folge 7')).toBeOnTheScreen()
    expect(screen.getByText('1:40')).toBeOnTheScreen()
    expect(screen.getByText('−28:20')).toBeOnTheScreen()
})

it('shows the picture of a video episode, muted and in step with the sound', async () => {
    playing()
    useStore.setState((state) => ({
        podcastEpisodeRecord: {
            ...state.podcastEpisodeRecord!,
            podcastEpisode: { ...state.podcastEpisodeRecord!.podcastEpisode, is_video: true },
        },
    }))

    await renderWithProviders(<PlayerScreen />)

    const video = await screen.findByTestId('episode-video')
    const player = video.props.player
    expect(player.muted).toBe(true)
    expect(player.currentTime).toBe(100)
    expect(player.play).toHaveBeenCalled()
    expect(screen.queryByTestId('cover')).toBeNull()

    // The sound pauses: the picture too.
    await act(() => mockStatus.set({ currentTime: 101, duration: 1800, playing: false }))
    await fireEvent.press(screen.getByRole('button', { name: 'pause' }))
    expect(player.pause).toHaveBeenCalled()
})

it('shows the cover for an audio episode', async () => {
    playing()
    await renderWithProviders(<PlayerScreen />)
    expect(screen.getByTestId('cover')).toBeOnTheScreen()
    expect(screen.queryByTestId('episode-video')).toBeNull()
})

it('pauses the local player', async () => {
    const audio = playing()
    await renderWithProviders(<PlayerScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'pause' }))

    expect(audio.pause).toHaveBeenCalled()
    expect(useStore.getState().isPlaying).toBe(false)
})

it('skips 15 seconds back and 30 forward, never past start or end', async () => {
    const audio = playing()
    await renderWithProviders(<PlayerScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'skip-back' }))
    await fireEvent.press(screen.getByRole('button', { name: 'skip-forward' }))
    expect(audio.seekTo.mock.calls).toEqual([[85], [130]])

    await act(async () => mockStatus.set({ currentTime: 5, duration: 1800, playing: true }))
    await fireEvent.press(screen.getByRole('button', { name: 'skip-back' }))
    await act(async () => mockStatus.set({ currentTime: 1790, duration: 1800, playing: true }))
    await fireEvent.press(screen.getByRole('button', { name: 'skip-forward' }))
    expect(audio.seekTo.mock.calls.slice(2)).toEqual([[0], [1800]])
})

it('seeks to where the slider was released', async () => {
    const audio = playing()
    await renderWithProviders(<PlayerScreen />)
    const slider = screen.getByTestId('seek-slider')

    await fireEvent(slider, 'slidingStart')
    await fireEvent(slider, 'valueChange', 900)
    expect(screen.getByText('15:00')).toBeOnTheScreen()
    await fireEvent(slider, 'slidingComplete', 900)

    expect(audio.seekTo).toHaveBeenCalledWith(900)
})

it('changes the speed step by step and starts over after the fastest', async () => {
    playing()
    useStore.setState({ playbackRate: 1.5 })
    await renderWithProviders(<PlayerScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'playback-speed' }))
    expect(screen.getByText('2×')).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole('button', { name: 'playback-speed' }))
    expect(useStore.getState().playbackRate).toBe(0.5)
})

it('starts the sleep timer and turns it off again', async () => {
    playing()
    await renderWithProviders(<PlayerScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'sleep-timer' }))
    expect(screen.queryByText('sleep-timer-off')).toBeNull()
    await fireEvent.press(screen.getAllByText('minutes-short')[1])
    expect(useSleepTimer.getState().endsAt).toBeGreaterThan(Date.now() + 14 * 60_000)

    await fireEvent.press(screen.getByRole('button', { name: 'sleep-timer-running' }))
    await fireEvent.press(screen.getByText('sleep-timer-off'))
    expect(useSleepTimer.getState().endsAt).toBeNull()
})

it('shows what plays next and goes there', async () => {
    playing()
    useStore.setState({ upNext: [{ podcastEpisode: anEpisode({ episode_id: 'ep-8', name: 'Folge 8' }) }] })
    await renderWithProviders(<PlayerScreen />)
    expect(screen.getByText('up-next')).toBeOnTheScreen()

    await fireEvent.press(screen.getByRole('button', { name: 'next-episode' }))

    expect(useStore.getState().podcastEpisodeRecord?.podcastEpisode.name).toBe('Folge 8')
    expect(screen.queryByText('up-next')).toBeNull()
})

describe('chapters and transcript', () => {
    const CHAPTERS = 'GET /api/v1/podcasts/episodes/{id}/chapters'
    const TRANSCRIPTS = 'GET /api/v1/podcasts/episodes/{id}/transcripts'
    const TRANSCRIPT = 'GET /api/v1/podcasts/episodes/{id}/transcript'
    const chapters = [
        { id: 'c1', title: 'Begrüßung', startTime: 0, endTime: 60 },
        { id: 'c2', title: 'Interview', startTime: 60, endTime: 900 },
    ]
    const open = async () => fireEvent.press(await screen.findByRole('button', { name: 'chapters-and-transcript' }))

    it('names the chapter that plays and jumps to another one', async () => {
        mockApi({ [CHAPTERS]: { json: chapters }, [TRANSCRIPTS]: { json: [] } })
        const audio = playing()
        await renderWithProviders(<PlayerScreen />)
        expect(await screen.findByText('Der Podcast · Interview')).toBeOnTheScreen()

        await open()
        expect(screen.getByRole('button', { name: /Interview/ })).toBeSelected()
        await fireEvent.press(screen.getByText('Begrüßung'))

        expect(audio.seekTo).toHaveBeenCalledWith(0)
        expect(requestsTo(TRANSCRIPT)).toHaveLength(0)
    })

    it('marks what is being said and plays from a tapped line', async () => {
        mockApi({
            [CHAPTERS]: { json: chapters },
            [TRANSCRIPTS]: { json: [{ id: 't', status: 'parsed' }] },
            [TRANSCRIPT]: {
                json: {
                    segments: [
                        { idx: 0, startMs: 99_000, speaker: 'Anna', text: 'Heute: Transkripte.' },
                        { idx: 1, startMs: 130_500, text: 'Danach Musik.' },
                    ],
                },
            },
        })
        const audio = playing()
        await renderWithProviders(<PlayerScreen />)
        await screen.findByText('Der Podcast · Interview')
        await open()
        await fireEvent.press(await screen.findByRole('tab', { name: 'transcript' }))

        expect(await screen.findByRole('button', { name: /Anna: Heute/ })).toBeSelected()
        await fireEvent.press(screen.getByText('Danach Musik.'))

        expect(audio.seekTo).toHaveBeenCalledWith(130.5)
    })

    it('marks the picked lines as an ad and takes it back', async () => {
        const SPONSORBLOCK = 'GET /api/v1/podcasts/episodes/{id}/sponsorblock'
        const MARK = 'POST /api/v1/podcasts/episodes/{id}/marked-ads'
        const UNMARK = 'DELETE /api/v1/marked-ads/{id}'
        let marked: object[] = []
        const line = (idx: number, text: string) => ({ idx, startMs: idx * 10_000, endMs: (idx + 1) * 10_000, text })
        mockApi({
            [CHAPTERS]: { json: [] },
            [TRANSCRIPTS]: { json: [{ id: 't', status: 'parsed' }] },
            [TRANSCRIPT]: { json: { segments: [line(0, 'Hallo.'), line(1, 'Kauft Socken.'), line(2, 'Mit Rabatt.')] } },
            [SPONSORBLOCK]: () => ({ json: { segments: marked, preferences: { enabled: false } } }),
            [MARK]: ({ body }) => {
                marked = [{ ...(body as object), uuid: 'marked-a1', markedAdId: 'a1', source: 'marked' }]
                return { json: { id: 'a1', text: 'ad' } }
            },
            [UNMARK]: () => {
                marked = []
                return { status: 204 }
            },
        })
        const audio = playing()
        await renderWithProviders(<PlayerScreen />)
        await open()

        await fireEvent.press(await screen.findByRole('button', { name: 'mark-ad' }))
        await fireEvent.press(screen.getByText('Mit Rabatt.'))
        await fireEvent.press(screen.getByText('Kauft Socken.'))
        // Picking a line must not play from it.
        expect(audio.seekTo).not.toHaveBeenCalled()
        await fireEvent.press(screen.getByRole('button', { name: 'mark-ad-save' }))

        expect(await screen.findByText('marked-ad')).toBeOnTheScreen()
        expect(requestsTo(MARK)[0]?.body).toEqual({ startMs: 10_000, endMs: 30_000 })
        await fireEvent.press(screen.getByRole('button', { name: 'unmark-ad' }))
        await waitFor(() => expect(screen.queryByText('marked-ad')).toBeNull())
        expect(requestsTo(UNMARK)).toHaveLength(1)
    })

    it('offers marking ads only to those the server lets', async () => {
        useStore.setState({ authType: 'basic', userProfile: { role: 'user' } as never })
        mockApi({
            [CHAPTERS]: { json: [] },
            [TRANSCRIPTS]: { json: [{ id: 't', status: 'parsed' }] },
            [TRANSCRIPT]: { json: { segments: [{ idx: 0, startMs: 0, endMs: 10_000, text: 'Hallo.' }] } },
        })
        playing()
        await renderWithProviders(<PlayerScreen />)
        await open()

        expect(await screen.findByText('Hallo.')).toBeOnTheScreen()
        expect(screen.queryByRole('button', { name: 'mark-ad' })).toBeNull()
    })

    it('offers nothing when the episode has neither', async () => {
        mockApi({ [CHAPTERS]: { json: [] }, [TRANSCRIPTS]: { json: [{ id: 't', status: 'failed' }] } })
        playing()
        await renderWithProviders(<PlayerScreen />)

        await waitFor(() => expect(requestsTo(TRANSCRIPTS)).toHaveLength(1))
        expect(screen.queryByRole('button', { name: 'chapters-and-transcript' })).toBeNull()
    })
})

describe('bookmarks', () => {
    const BOOKMARKS = '/api/v1/podcasts/episodes/{id}/bookmarks'
    type Bookmark = { id: string; position: number; note: string; createdAt: string }
    // A small server that keeps them.
    let stored: Bookmark[] = []

    beforeEach(() => {
        stored = [{ id: 'b1', position: 65, note: 'Buchtipp', createdAt: '' }]
        mockApi({
            [`GET ${BOOKMARKS}`]: () => ({ json: stored }),
            [`POST ${BOOKMARKS}`]: ({ body }) => {
                const created = { ...(body as Bookmark), id: 'b2', createdAt: '' }
                stored = [...stored, created]
                return { json: created }
            },
            'DELETE /api/v1/bookmarks/{id}': ({ path }) => {
                stored = stored.filter((bookmark) => !path.endsWith(bookmark.id))
                return { json: {} }
            },
        })
    })

    it('sets one with a note at the current position and plays from it', async () => {
        const audio = playing()
        await renderWithProviders(<PlayerScreen />)
        await fireEvent.press(screen.getByRole('button', { name: 'bookmarks' }))

        await fireEvent.changeText(await screen.findByLabelText('bookmark-note'), 'Studie nachlesen')
        await fireEvent.press(screen.getByRole('button', { name: 'bookmark-add' }))

        expect(await screen.findByText('Studie nachlesen')).toBeOnTheScreen()
        expect(requestsTo(`POST ${BOOKMARKS}`)[0].body).toEqual({ position: 100, note: 'Studie nachlesen' })
        await fireEvent.press(screen.getByRole('button', { name: 'bookmark-play: Buchtipp' }))
        expect(audio.seekTo).toHaveBeenCalledWith(65)
    })

    it('deletes one', async () => {
        playing()
        await renderWithProviders(<PlayerScreen />)
        await fireEvent.press(screen.getByRole('button', { name: 'bookmarks' }))

        await fireEvent.press(await screen.findByRole('button', { name: 'bookmark-delete' }))

        expect(await screen.findByText('bookmarks-empty')).toBeOnTheScreen()
    })
})

describe('while casting', () => {
    beforeEach(() => {
        mockApi({ [CONTROL]: { json: {} } })
        playing(undefined)
        useStore
            .getState()
            .setCastSession({ session_id: 's1', state: 'playing', position_secs: 600, volume: 1 } as never, 'Küche')
    })

    it('shows the position on the cast device and controls it', async () => {
        await renderWithProviders(<PlayerScreen />)
        expect(screen.getByText('10:00')).toBeOnTheScreen()
        // Speed and sleep timer are the phone's.
        expect(screen.queryByRole('button', { name: 'playback-speed' })).toBeNull()

        await fireEvent.press(screen.getByRole('button', { name: 'pause' }))
        await fireEvent.press(screen.getByRole('button', { name: 'skip-forward' }))

        await waitFor(() => expect(requestsTo(CONTROL)).toHaveLength(2))
        expect(requestsTo(CONTROL).map((r) => r.body)).toEqual([{ cmd: 'pause' }, { cmd: 'seek', position_secs: 630 }])
    })

    it('seeks the cast device with the slider', async () => {
        await renderWithProviders(<PlayerScreen />)

        await fireEvent(screen.getByTestId('seek-slider'), 'slidingComplete', 1200)

        await waitFor(() => expect(requestsTo(CONTROL)[0]?.body).toEqual({ cmd: 'seek', position_secs: 1200 }))
    })
})

it('shares the episode from the options', async () => {
    playing()
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' })
    await renderWithProviders(<PlayerScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'more' }))
    await fireEvent.press(await screen.findByText('share'))

    expect(share).toHaveBeenCalledWith({ message: 'share-podcast' })
})

it.each([
    ['in the header', 0],
    ['below the title', 1],
])('opens the podcast from its name %s, without leaving the player behind', async (_place, index) => {
    playing()
    await renderWithProviders(<PlayerScreen />)

    await fireEvent.press(screen.getAllByRole('link', { name: 'go-to-podcast: Der Podcast' })[index])

    const { podcast_id } = useStore.getState().podcastEpisodeRecord!.podcastEpisode
    expect(router.push).toHaveBeenCalledWith({ pathname: '/podcasts/[id]/details', params: { id: podcast_id } })
    // The player closes first, so Back from the podcast doesn't open it again.
    expect(jest.mocked(router.back).mock.invocationCallOrder[0]).toBeLessThan(
        jest.mocked(router.push).mock.invocationCallOrder[0],
    )
})

it('has no link when the podcast is not known', async () => {
    playing()
    useStore.setState((state) => ({
        podcastEpisodeRecord: { ...state.podcastEpisodeRecord!, podcast: undefined as never },
    }))

    await renderWithProviders(<PlayerScreen />)

    expect(screen.queryByRole('link')).toBeNull()
})
