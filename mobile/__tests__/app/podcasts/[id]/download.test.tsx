import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Alert } from 'react-native'
import PodcastDownloadScreen from '@/app/podcasts/[id]/download'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}))

const OWN = 'GET /api/v1/podcasts/42/settings'
const INSTANCE = 'GET /api/v1/settings'
const SAVE = 'PUT /api/v1/podcasts/42/settings'
const own = (overrides: object = {}) => ({
    activated: true,
    podcastId: '42',
    autoDownload: true,
    downloadQuality: 'video-720',
    ...overrides,
})

beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: '42' })
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
})

afterEach(() => jest.restoreAllMocks())

it('saves the chosen quality and keeps the other settings of the podcast', async () => {
    mockApi({ [OWN]: { json: own() }, [INSTANCE]: { json: {} }, [SAVE]: { json: own() } })

    await renderWithProviders(<PodcastDownloadScreen />)

    await fireEvent.press(await screen.findByText('download-quality-video-1080'))
    await fireEvent.press(screen.getByText('save'))

    await waitFor(() => expect(requestsTo(SAVE)).toHaveLength(1))
    expect(requestsTo(SAVE)[0].body).toMatchObject({
        podcastId: '42',
        activated: true,
        autoDownload: true,
        downloadQuality: 'video-1080',
    })
    expect(router.back).toHaveBeenCalled()
})

it('starts from the instance settings, inactive and audio only, when the podcast has none of its own', async () => {
    mockApi({
        [OWN]: { status: 404, json: {} },
        [INSTANCE]: { json: { autoDownload: false, podcastPrefill: 3 } },
        [SAVE]: { json: own() },
    })

    await renderWithProviders(<PodcastDownloadScreen />)

    await fireEvent.press(await screen.findByText('save'))

    await waitFor(() => expect(requestsTo(SAVE)).toHaveLength(1))
    expect(requestsTo(SAVE)[0].body).toMatchObject({
        activated: false,
        autoDownload: false,
        podcastPrefill: 3,
        downloadQuality: 'audio',
    })
})

it('tells the admin when the setting could not be saved and stays on the screen', async () => {
    mockApi({ [OWN]: { json: own() }, [INSTANCE]: { json: {} }, [SAVE]: { status: 500, json: {} } })
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.mocked(router.back).mockClear()

    await renderWithProviders(<PodcastDownloadScreen />)
    await fireEvent.press(await screen.findByText('save'))

    await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'download-quality-save-failed'))
    expect(router.back).not.toHaveBeenCalled()
})
