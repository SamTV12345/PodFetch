import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { Alert, type AlertButton } from 'react-native'
import MoreScreen from '@/app/(tabs)/more'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }))

const USER = 'PUT /api/v1/users/{username}'
const PROFILE = 'GET /api/v1/users/{username}'

const profile = (overrides: Record<string, unknown> = {}) => ({
    username: 'anna',
    role: 'user',
    readOnly: false,
    apiKey: 'old-key',
    ...overrides,
})

const loggedInAs = (overrides: Record<string, unknown> = {}) => {
    useStore.setState({
        serverUrl: 'https://pod.example',
        authType: 'basic',
        basicAuthUsername: 'anna',
        basicAuthPassword: 'geheim',
        offlineMode: false,
        themePreference: 'system',
    })
    useStore.getState().setUserProfile(profile(overrides) as never)
}

const answerAlert = async (alert: jest.SpyInstance, label: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[]
    await act(async () => {
        await buttons.find((button) => button.text === label)?.onPress?.()
    })
}

let alert: jest.SpyInstance
beforeEach(() => {
    loggedInAs()
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('shows the account with its role', async () => {
    await renderWithProviders(<MoreScreen />)

    expect(screen.getByText('anna')).toBeOnTheScreen()
    expect(screen.getByText('role-user')).toBeOnTheScreen()
    expect(screen.getByText('https://pod.example')).toBeOnTheScreen()
    expect(screen.queryByText('admin-functions')).toBeNull()
})

describe('changing the password', () => {
    const openForm = async () => {
        await renderWithProviders(<MoreScreen />)
        await fireEvent.press(screen.getByRole('button', { name: 'change-password' }))
    }

    const submit = async (password: string, confirmation: string) => {
        await fireEvent.changeText(screen.getByPlaceholderText('new-password'), password)
        await fireEvent.changeText(screen.getByPlaceholderText('confirm-password'), confirmation)
        await fireEvent.press(screen.getByRole('button', { name: 'save' }))
    }

    it('saves the new password on the server and for the next requests', async () => {
        mockApi({ [USER]: { json: profile() }, 'GET /api/v1/podcasts': { json: [] } })
        await openForm()

        await submit('neu-und-lang', 'neu-und-lang')

        await waitFor(() => expect(alert).toHaveBeenCalledWith('success', 'password-changed'))
        const [request] = requestsTo(USER)
        expect(request.body).toEqual({ username: 'anna', password: 'neu-und-lang' })
        expect(request.headers.get('Authorization')).toBe(`Basic ${btoa('anna:geheim')}`)
        expect(useStore.getState().basicAuthPassword).toBe('neu-und-lang')
        expect(screen.queryByPlaceholderText('new-password')).toBeNull()
    })

    it('keeps the session token when the account has two-factor login', async () => {
        useStore.setState({ basicAuthPassword: 'session-1' })
        // The new password alone is refused while two-factor login is on.
        mockApi({ [USER]: { json: profile() }, 'GET /api/v1/podcasts': { status: 403, json: {} } })
        await openForm()

        await submit('neu-und-lang', 'neu-und-lang')

        await waitFor(() => expect(alert).toHaveBeenCalledWith('success', 'password-changed'))
        expect(useStore.getState().basicAuthPassword).toBe('session-1')
    })

    it('refuses passwords that do not match', async () => {
        await openForm()

        await submit('eins', 'zwei')

        expect(alert).toHaveBeenCalledWith('error', 'passwords-no-match')
        expect(requestsTo(USER)).toEqual([])
    })

    it('needs a new password', async () => {
        await openForm()

        await submit('', '')

        expect(alert).toHaveBeenCalledWith('error', 'password-required')
    })

    it('keeps the old password when the server refuses', async () => {
        mockApi({ [USER]: { status: 400, json: {} } })
        await openForm()

        await submit('neu', 'neu')

        await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'password-change-failed'))
        expect(useStore.getState().basicAuthPassword).toBe('geheim')
    })

    it('can be cancelled', async () => {
        await openForm()

        await fireEvent.press(screen.getByRole('button', { name: 'cancel' }))

        expect(screen.queryByPlaceholderText('new-password')).toBeNull()
    })
})

describe('api key', () => {
    it('copies the key', async () => {
        await renderWithProviders(<MoreScreen />)

        await fireEvent.press(screen.getByRole('button', { name: 'copied' }))

        expect(Clipboard.setStringAsync).toHaveBeenCalledWith('old-key')
        expect(alert).toHaveBeenCalledWith('copied', 'api-key-copied')
    })

    it('generates a new key after confirmation', async () => {
        mockApi({ [USER]: ({ body }) => ({ json: profile({ apiKey: (body as { apiKey: string }).apiKey }) }) })
        await renderWithProviders(<MoreScreen />)

        await fireEvent.press(screen.getByRole('button', { name: 'generate-new-api-key' }))
        await answerAlert(alert, 'generate')

        const sent = (requestsTo(USER)[0].body as { apiKey: string }).apiKey
        expect(sent).toMatch(/^[0-9a-f]{32}$/)
        await waitFor(() => expect(useStore.getState().userApiKey).toBe(sent))
        expect(screen.getByText(sent)).toBeOnTheScreen()
    })

    it('is read-only for read-only accounts', async () => {
        loggedInAs({ readOnly: true })

        await renderWithProviders(<MoreScreen />)

        expect(screen.getByText('read-only')).toBeOnTheScreen()
        expect(screen.queryByRole('button', { name: 'generate-new-api-key' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'change-password' })).toBeNull()
    })
})

it('reloads the profile from the server', async () => {
    mockApi({ [PROFILE]: { json: profile({ role: 'admin' }) } })
    await renderWithProviders(<MoreScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'refresh' }))

    await waitFor(() => expect(screen.getByText('role-admin')).toBeOnTheScreen())
    expect(alert).toHaveBeenCalledWith('success', 'profile-refreshed')
})

it('switches and remembers the theme', async () => {
    await renderWithProviders(<MoreScreen />)

    await fireEvent.press(screen.getByRole('tab', { name: 'dark' }))

    expect(useStore.getState().themePreference).toBe('dark')
    expect(screen.getByRole('tab', { name: 'dark' })).toBeSelected()
})

it('turns offline mode on and explains what it means', async () => {
    await renderWithProviders(<MoreScreen />)

    await fireEvent(screen.getByRole('switch', { name: 'offline-mode' }), 'valueChange', true)

    expect(useStore.getState().offlineMode).toBe(true)
    expect(screen.getByText('offline-mode-active-hint')).toBeOnTheScreen()
})

describe('administration', () => {
    beforeEach(() => loggedInAs({ role: 'admin' }))

    it.each([
        ['add-podcast', '/add-podcast'],
        ['manage-podcasts', '/managePodcasts'],
        ['manage-users', '/users'],
        ['manage-invites', '/invites'],
    ])('opens %p', async (title, path) => {
        await renderWithProviders(<MoreScreen />)

        await fireEvent.press(screen.getByText(title))

        expect(router.push).toHaveBeenCalledWith(path)
    })

    it('is unavailable offline', async () => {
        useStore.setState({ offlineMode: true })
        await renderWithProviders(<MoreScreen />)

        await fireEvent.press(screen.getByText('add-podcast'))

        expect(screen.getByText('admin-offline-warning')).toBeOnTheScreen()
        expect(router.push).not.toHaveBeenCalled()
    })
})

it('disconnects from the server after asking', async () => {
    await renderWithProviders(<MoreScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'disconnect' }))
    await answerAlert(alert, 'disconnect')

    expect(router.replace).toHaveBeenCalledWith('/server-setup')
    expect(useStore.getState()).toMatchObject({ serverUrl: null, authType: 'none', basicAuthPassword: null })
})

it('leads to the downloads', async () => {
    loggedInAs()
    await renderWithProviders(<MoreScreen />)

    await fireEvent.press(screen.getByRole('button', { name: /downloads/ }))

    expect(router.push).toHaveBeenCalledWith('/downloads')
})
