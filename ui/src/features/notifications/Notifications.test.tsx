import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import type { components } from '../../../schema'
import { API } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { Notifications } from './Notifications'

type Notification = components['schemas']['Notification']

const aNotification = (id: string, createdAt: string, message: string): Notification => ({
    id,
    createdAt,
    message,
    status: 'unread',
    typeOfMessage: 'Download',
})

const setup = ({ failDismiss = false } = {}) => {
    let unread = [
        aNotification('1', '2026-01-01T10:00:00Z', 'Older episode'),
        aNotification('2', '2026-01-02T10:00:00Z', 'Newer episode'),
    ]
    server.use(
        http.get(`${API}/api/v1/notifications/unread`, () => HttpResponse.json(unread)),
        http.put(`${API}/api/v1/notifications/dismiss`, async ({ request }) => {
            if (failDismiss) {
                return new HttpResponse('nope', { status: 500 })
            }
            const { id } = (await request.json()) as { id: string }
            unread = unread.filter((notification) => notification.id !== id)
            return new HttpResponse(null, { status: 200 })
        }),
        http.put(`${API}/api/v1/notifications/dismiss-all`, () => {
            unread = []
            return new HttpResponse(null, { status: 200 })
        }),
    )
    renderWithProviders(<Notifications />)
    const open = async () => {
        await userEvent.click(screen.getByRole('button', { name: 'Open notifications' }))
        return screen.findByRole('list', { name: 'Notifications' })
    }
    return { open }
}

describe('Notifications', () => {
    it('shows episode names with special characters as they are', async () => {
        server.use(
            http.get(`${API}/api/v1/notifications/unread`, () =>
                HttpResponse.json([aNotification('1', '2026-01-01T10:00:00Z', 'Fest & Flauschig <live>')]),
            ),
        )
        renderWithProviders(<Notifications />)
        await userEvent.click(await screen.findByRole('button', { name: 'Open notifications' }))
        const list = await screen.findByRole('list', { name: 'Notifications' })
        expect(within(list).getByText(/Fest & Flauschig <live>/)).toBeInTheDocument()
    })

    it('shows the unread count and lists the newest notification first', async () => {
        const { open } = setup()
        expect(await screen.findByText('2')).toBeInTheDocument()

        const items = within(await open()).getAllByRole('listitem')
        expect(items.map((item) => item.textContent)).toEqual([
            expect.stringContaining('Newer episode'),
            expect.stringContaining('Older episode'),
        ])
    })

    it('dismisses a single notification', async () => {
        const { open } = setup()
        const list = await open()
        await userEvent.click(within(list).getAllByRole('button', { name: 'Dismiss notification' })[0] as HTMLElement)

        await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1))
        expect(within(list).getByText(/Older episode/)).toBeInTheDocument()
    })

    it('puts a notification back when dismissing it fails', async () => {
        const { open } = setup({ failDismiss: true })
        const list = await open()
        await userEvent.click(within(list).getAllByRole('button', { name: 'Dismiss notification' })[0] as HTMLElement)

        await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2))
    })

    it('clears all notifications with one request', async () => {
        const { open } = setup()
        await open()
        await userEvent.click(screen.getByRole('button', { name: 'Clear all' }))

        expect(await screen.findByText("You're all caught up.")).toBeInTheDocument()
    })
})
