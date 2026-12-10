import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { API, apiGet } from '../../../../test/api'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import { type Channel, describeTarget, isComplete, MASKED_SECRET, newChannel, serverReason } from './channelForm'
import { SettingsNotifications } from './SettingsNotifications'

const toast = vi.hoisted(() => vi.fn())
vi.mock('@/lib/toast', () => ({ enqueueSnackbar: toast }))

const gotify: Channel = {
    id: 'c-1',
    name: 'Phone',
    config: { kind: 'gotify', url: 'https://gotify.example.com', token: MASKED_SECRET },
    linkBaseUrl: 'https://podcasts.example.com/',
    enabled: true,
    onNewEpisode: true,
    onDownloadFailed: false,
    createdAt: '2026-12-09T18:00:00Z',
}

beforeEach(() => toast.mockClear())

describe('SettingsNotifications', () => {
    it('adds an ntfy channel from the empty state', async () => {
        let stored: Channel[] = []
        let posted: unknown
        server.use(
            http.get(`${API}/api/v1/notifications/channels`, () => HttpResponse.json(stored)),
            http.post(`${API}/api/v1/notifications/channels`, async ({ request }) => {
                posted = await request.json()
                stored = [
                    {
                        ...gotify,
                        id: 'c-2',
                        name: 'Podcasts',
                        config: { kind: 'ntfy', topicUrl: 'https://ntfy.sh/pods-x7' },
                    },
                ]
                return HttpResponse.json(stored[0])
            }),
        )
        renderWithProviders(<SettingsNotifications />)

        await userEvent.click(await screen.findByRole('button', { name: 'Add channel' }))
        const dialog = await screen.findByRole('dialog')
        const save = within(dialog).getByRole('button', { name: 'Save' })
        expect(save).toBeDisabled()

        await userEvent.clear(within(dialog).getByLabelText('Name'))
        await userEvent.type(within(dialog).getByLabelText('Name'), 'Podcasts')
        await userEvent.type(within(dialog).getByLabelText('Topic URL'), 'https://ntfy.sh/pods-x7')
        await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Failed downloads' }))
        await userEvent.click(save)

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(posted).toMatchObject({
            name: 'Podcasts',
            config: { kind: 'ntfy', topicUrl: 'https://ntfy.sh/pods-x7', token: null },
            enabled: true,
            onNewEpisode: true,
            onDownloadFailed: false,
        })
        expect((posted as { linkBaseUrl: string }).linkBaseUrl).toMatch(/^http:\/\/localhost.*\/$/)
        expect(await screen.findByText('Podcasts')).toBeInTheDocument()
        expect(screen.getByText(/ntfy\.sh · pods-x7/)).toBeInTheDocument()
        expect(toast).toHaveBeenCalledWith('Saved Podcasts', { variant: 'success' })
    })

    it('switches fields with the channel type', async () => {
        server.use(apiGet('/api/v1/notifications/channels', []))
        renderWithProviders(<SettingsNotifications />)

        await userEvent.click(await screen.findByRole('button', { name: 'Add channel' }))
        const dialog = await screen.findByRole('dialog')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Telegram' }))

        expect(within(dialog).getByLabelText('Name')).toHaveValue('Telegram')
        expect(within(dialog).getByLabelText('Bot token')).toHaveAttribute('type', 'password')
        expect(within(dialog).getByLabelText('Chat ID')).toBeInTheDocument()
        expect(within(dialog).queryByLabelText('Topic URL')).not.toBeInTheDocument()
    })

    it('shows why the server rejected a channel', async () => {
        server.use(
            apiGet('/api/v1/notifications/channels', []),
            http.post(`${API}/api/v1/notifications/channels`, () =>
                HttpResponse.text('Bad Request: The ntfy topic URL needs a topic', { status: 400 }),
            ),
        )
        renderWithProviders(<SettingsNotifications />)

        await userEvent.click(await screen.findByRole('button', { name: 'Add channel' }))
        const dialog = await screen.findByRole('dialog')
        await userEvent.type(within(dialog).getByLabelText('Topic URL'), 'https://ntfy.sh/')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

        expect(await within(dialog).findByRole('alert')).toHaveTextContent('The ntfy topic URL needs a topic')
    })

    it('edits a channel without ever seeing its token', async () => {
        let put: unknown
        server.use(
            apiGet('/api/v1/notifications/channels', [gotify]),
            http.put(`${API}/api/v1/notifications/channels/:id`, async ({ request }) => {
                put = await request.json()
                return HttpResponse.json(gotify)
            }),
        )
        renderWithProviders(<SettingsNotifications />)

        expect(await screen.findByText('Phone')).toBeInTheDocument()
        expect(screen.getByText(/gotify\.example\.com · New episodes/)).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Edit Phone' }))
        const dialog = await screen.findByRole('dialog')
        expect(within(dialog).queryByRole('button', { name: 'Telegram' })).not.toBeInTheDocument()
        expect(within(dialog).getByLabelText('Application token')).toHaveValue(MASKED_SECRET)
        await userEvent.type(within(dialog).getByLabelText('Name'), ' 2')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

        await waitFor(() =>
            expect(put).toMatchObject({
                name: 'Phone 2',
                config: { kind: 'gotify', url: 'https://gotify.example.com', token: MASKED_SECRET },
            }),
        )
    })

    it('switches a channel off and on', async () => {
        let put: unknown
        server.use(
            apiGet('/api/v1/notifications/channels', [gotify]),
            http.put(`${API}/api/v1/notifications/channels/:id`, async ({ request }) => {
                put = await request.json()
                return HttpResponse.json({ ...gotify, enabled: false })
            }),
        )
        renderWithProviders(<SettingsNotifications />)

        await userEvent.click(await screen.findByRole('switch', { name: 'Phone on' }))

        await waitFor(() => expect(put).toMatchObject({ enabled: false, name: 'Phone' }))
    })

    it('sends a test and says what went wrong', async () => {
        server.use(
            apiGet('/api/v1/notifications/channels', [gotify]),
            http.post(`${API}/api/v1/notifications/channels/:id/test`, () =>
                HttpResponse.json({ success: false, error: 'Gotify answered 401 Unauthorized' }),
            ),
        )
        renderWithProviders(<SettingsNotifications />)

        await userEvent.click(await screen.findByRole('button', { name: 'Send a test to Phone' }))

        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith('Phone did not get the test: Gotify answered 401 Unauthorized', {
                variant: 'error',
            }),
        )
    })

    it('deletes a channel after asking', async () => {
        let deleted = ''
        server.use(
            apiGet('/api/v1/notifications/channels', [gotify]),
            http.delete(`${API}/api/v1/notifications/channels/:id`, ({ params }) => {
                deleted = String(params.id)
                return new HttpResponse(null, { status: 204 })
            }),
        )
        renderWithProviders(<SettingsNotifications />)

        await userEvent.click(await screen.findByRole('button', { name: 'Delete Phone' }))
        expect(deleted).toBe('')
        await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))

        await waitFor(() => expect(deleted).toBe('c-1'))
    })
})

describe('channelForm', () => {
    it('describes targets without secrets', () => {
        expect(describeTarget({ kind: 'ntfy', topicUrl: 'https://ntfy.sh/pods', token: MASKED_SECRET })).toBe(
            'ntfy.sh · pods',
        )
        expect(describeTarget({ kind: 'telegram', botToken: MASKED_SECRET, chatId: '42' })).toBe('Chat 42')
        expect(describeTarget({ kind: 'webhook', url: 'https://hooks.example.com/x' })).toBe('hooks.example.com')
        expect(describeTarget({ kind: 'gotify', url: 'not a url', token: 'x' })).toBe('not a url')
    })

    it('knows when the required fields are filled', () => {
        const channel = newChannel('gotify', 'http://localhost/')
        expect(isComplete(channel)).toBe(false)
        expect(isComplete({ ...channel, config: { kind: 'gotify', url: 'https://g', token: 't' } })).toBe(true)
        expect(isComplete({ ...channel, name: ' ', config: { kind: 'webhook', url: 'https://w' } })).toBe(false)
    })

    it('reads the reason from a failed request', () => {
        expect(serverReason(new Error('Request failed: Bad Request: The name is missing'))).toBe('The name is missing')
        expect(serverReason('nope')).toBeUndefined()
    })
})
