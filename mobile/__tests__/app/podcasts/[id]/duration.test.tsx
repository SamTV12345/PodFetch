import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { router, useLocalSearchParams } from 'expo-router'
import PodcastDurationScreen from '@/app/podcasts/[id]/duration'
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
    minDurationSeconds: 300,
    maxDurationSeconds: null,
    ...overrides,
})

beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: '42' })
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
})

afterEach(() => jest.restoreAllMocks())

it('shows the saved limits in minutes and saves a changed one in seconds, keeping the other settings', async () => {
    mockApi({ [OWN]: { json: own() }, [INSTANCE]: { json: {} }, [SAVE]: { json: own() } })

    await renderWithProviders(<PodcastDurationScreen />)

    const minimum = await screen.findByDisplayValue('5')
    await fireEvent.changeText(minimum, '10')
    await fireEvent.press(screen.getByText('save'))

    await waitFor(() => expect(requestsTo(SAVE)).toHaveLength(1))
    expect(requestsTo(SAVE)[0].body).toMatchObject({
        podcastId: '42',
        activated: true,
        autoDownload: true,
        minDurationSeconds: 600,
    })
    expect(router.back).toHaveBeenCalled()
})

it('starts from the instance settings, inactive, when the podcast has none of its own', async () => {
    mockApi({
        [OWN]: { status: 404, json: {} },
        [INSTANCE]: { json: { autoDownload: false, podcastPrefill: 3 } },
        [SAVE]: { json: own() },
    })

    await renderWithProviders(<PodcastDurationScreen />)

    await fireEvent.changeText((await screen.findAllByPlaceholderText('no-limit'))[1], '90')
    await fireEvent.press(screen.getByText('save'))

    await waitFor(() => expect(requestsTo(SAVE)).toHaveLength(1))
    expect(requestsTo(SAVE)[0].body).toMatchObject({
        activated: false,
        autoDownload: false,
        podcastPrefill: 3,
        minDurationSeconds: null,
        maxDurationSeconds: 5400,
    })
})

it('refuses a minimum above the maximum without asking the server', async () => {
    mockApi({ [OWN]: { json: own({ minDurationSeconds: 600, maxDurationSeconds: 60 }) }, [INSTANCE]: { json: {} } })

    await renderWithProviders(<PodcastDurationScreen />)

    expect(await screen.findByText('duration-limits-invalid')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('save'))
    expect(requestsTo(SAVE)).toHaveLength(0)
})
