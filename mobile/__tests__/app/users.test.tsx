import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native'
import { Alert, type AlertButton } from 'react-native'
import UsersScreen from '@/app/users'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'

const user = (id: string, username: string, role = 'user') => ({
    id,
    username,
    role,
    createdAt: '2026-01-01T00:00:00Z',
    explicitConsent: true,
    readOnly: false,
})

const answerAlert = async (alert: jest.SpyInstance, label: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[]
    await act(async () => {
        await buttons.find((button) => button.text === label)?.onPress?.()
    })
}

let alert: jest.SpyInstance
beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'basic', basicAuthUsername: 'anna' })
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

const rowOf = (username: string) => screen.getByText(username).parent?.parent as never

it('marks the own account and never offers to delete it', async () => {
    mockApi({ 'GET /api/v1/users': { json: [user('1', 'anna', 'admin'), user('2', 'ben')] } })

    await renderWithProviders(<UsersScreen />)

    await screen.findByText('anna')
    expect(within(rowOf('anna')).getByText('you')).toBeOnTheScreen()
    expect(screen.getAllByRole('button', { name: 'delete' })).toHaveLength(1)
})

it('lets admins delete other admins, like the web', async () => {
    let users = [user('1', 'anna', 'admin'), user('2', 'chef', 'admin')]
    mockApi({
        'GET /api/v1/users': () => ({ json: users }),
        'DELETE /api/v1/users/{username}': () => {
            users = users.filter((u) => u.username !== 'chef')
            return { json: {} }
        },
    })
    await renderWithProviders(<UsersScreen />)

    await screen.findByText('chef')
    // Only the other admin can be deleted; the own account has no delete button.
    expect(screen.getAllByRole('button', { name: 'delete' })).toHaveLength(1)
    await fireEvent.press(within(rowOf('chef').parent as never).getByRole('button', { name: 'delete' }))
    await answerAlert(alert, 'delete')

    await waitFor(() => expect(screen.queryByText('chef')).toBeNull())
    expect(requestsTo('DELETE /api/v1/users/{username}')[0].path).toBe('/api/v1/users/chef')
})

it('deletes another user after asking', async () => {
    let users = [user('1', 'anna', 'admin'), user('2', 'ben')]
    mockApi({
        'GET /api/v1/users': () => ({ json: users }),
        'DELETE /api/v1/users/{username}': () => {
            users = users.filter((u) => u.username !== 'ben')
            return { json: {} }
        },
    })
    await renderWithProviders(<UsersScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'delete' }))
    await answerAlert(alert, 'delete')

    await waitFor(() => expect(screen.queryByText('ben')).toBeNull())
    expect(requestsTo('DELETE /api/v1/users/{username}')[0].path).toBe('/api/v1/users/ben')
    expect(alert).toHaveBeenLastCalledWith('success', 'user-deleted')
})

it('tells the admin when the user could not be deleted', async () => {
    mockApi({
        'GET /api/v1/users': { json: [user('1', 'anna'), user('2', 'ben')] },
        'DELETE /api/v1/users/{username}': { status: 500, json: {} },
    })
    await renderWithProviders(<UsersScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'delete' }))
    await answerAlert(alert, 'delete')

    await waitFor(() => expect(alert).toHaveBeenLastCalledWith('error', 'delete-user-error'))
    expect(screen.getByText('ben')).toBeOnTheScreen()
})
