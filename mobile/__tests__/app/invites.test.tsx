import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import * as Clipboard from 'expo-clipboard'
import { Alert, type AlertButton } from 'react-native'
import InvitesScreen from '@/app/invites'
import { useStore } from '@/store/store'
import { mockApi, requestsTo } from '@/test/api'
import { renderWithProviders } from '@/test/render'

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }))

const LIST = 'GET /api/v1/invites'
const DAY = 24 * 60 * 60 * 1000
const invite = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    role: 'user',
    createdAt: new Date(Date.now() - DAY).toISOString(),
    expiresAt: new Date(Date.now() + 7 * DAY).toISOString(),
    acceptedAt: null,
    explicitConsent: false,
    ...overrides,
})

const answerAlert = async (alert: jest.SpyInstance, label: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[]
    await act(async () => {
        await buttons.find((button) => button.text === label)?.onPress?.()
    })
}

let alert: jest.SpyInstance
beforeEach(() => {
    useStore.setState({ serverUrl: 'https://pod.example', authType: 'none' })
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('says when there are no invites', async () => {
    mockApi({ [LIST]: { json: [] } })

    await renderWithProviders(<InvitesScreen />)

    expect(await screen.findByText('no-invites')).toBeOnTheScreen()
})

it('marks accepted and expired invites and only offers what still makes sense', async () => {
    mockApi({
        [LIST]: {
            json: [
                invite('open'),
                invite('used', { acceptedAt: new Date().toISOString(), role: 'admin' }),
                invite('old', { expiresAt: new Date(Date.now() - DAY).toISOString() }),
            ],
        },
    })

    await renderWithProviders(<InvitesScreen />)

    expect(await screen.findByText('accepted')).toBeOnTheScreen()
    expect(screen.getByText('expired')).toBeOnTheScreen()
    expect(screen.getByText('cannot-delete-accepted')).toBeOnTheScreen()
    // Only the open invite can be shared; open and expired ones can be deleted.
    expect(screen.getAllByRole('button', { name: 'copy-link' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'delete' })).toHaveLength(2)
})

it('copies the link the invited person opens in the web app', async () => {
    mockApi({ [LIST]: { json: [invite('inv-1')] } })
    await renderWithProviders(<InvitesScreen />)

    await fireEvent.press(await screen.findByRole('button', { name: 'copy-link' }))

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://pod.example/ui/invite/inv-1')
})

it('creates an admin invite and copies its link', async () => {
    const invites = [invite('a')]
    mockApi({
        [LIST]: () => ({ json: invites }),
        'POST /api/v1/invites': ({ body }) => {
            const created = invite('new-1', body as Record<string, unknown>)
            invites.push(created)
            return { json: created }
        },
    })
    await renderWithProviders(<InvitesScreen />)
    await screen.findAllByRole('button', { name: 'delete' })

    await fireEvent.press(screen.getByRole('button', { name: 'create-invite' }))
    await fireEvent.press(screen.getByRole('tab', { name: 'role-admin' }))
    await fireEvent.press(screen.getByRole('button', { name: 'create' }))

    await waitFor(() => expect(alert).toHaveBeenCalledWith('success', 'invite-created-copied'))
    expect(requestsTo('POST /api/v1/invites')[0].body).toEqual({ role: 'admin', explicitConsent: false })
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://pod.example/ui/invite/new-1')
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'delete' })).toHaveLength(2))
})

it('tells the user when the invite could not be created', async () => {
    mockApi({ [LIST]: { json: [] }, 'POST /api/v1/invites': { status: 500, json: {} } })
    await renderWithProviders(<InvitesScreen />)
    await screen.findByText('no-invites')

    await fireEvent.press(screen.getByRole('button', { name: 'create-invite' }))
    await fireEvent.press(screen.getByRole('button', { name: 'create' }))

    await waitFor(() => expect(alert).toHaveBeenCalledWith('error', 'create-invite-error'))
})

it('deletes an invite after asking', async () => {
    let invites = [invite('keep'), invite('drop')]
    mockApi({
        [LIST]: () => ({ json: invites }),
        'DELETE /api/v1/invites/{invite_id}': ({ path }) => {
            invites = invites.filter((i) => !path.endsWith(i.id))
            return { json: {} }
        },
    })
    await renderWithProviders(<InvitesScreen />)
    const [, second] = await screen.findAllByRole('button', { name: 'delete' })

    await fireEvent.press(second)
    await answerAlert(alert, 'delete')

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'delete' })).toHaveLength(1))
    expect(requestsTo('DELETE /api/v1/invites/{invite_id}')[0].path).toBe('/api/v1/invites/drop')
})
