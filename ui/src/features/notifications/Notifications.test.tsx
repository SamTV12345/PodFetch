import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { anEpisode } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { groupNotifications, parseNotificationTime } from './grouping'
import { Notifications } from './Notifications'
import type { Notification } from './useNotifications'

const hoursAgo = (hours: number) =>
    new Date(Date.now() - hours * 3600 * 1000).toISOString().replace('T', ' ').replace('Z', '')

const downloaded = (id: string, name: string, hours: number, status = 'unread'): Notification => ({
    id,
    createdAt: hoursAgo(hours),
    message: name,
    status,
    typeOfMessage: 'Download',
    podcastId: 'p-dark',
    podcastName: 'Darknet Diaries',
    episode: anEpisode({ id: `ep-${id}`, episode_id: `feed-${id}`, podcast_id: 'p-dark', name }).podcastEpisode,
})

const failed = (id: string, name: string, reason: string, hours: number): Notification => ({
    ...downloaded(id, name, hours),
    typeOfMessage: 'DownloadFailed',
    detail: reason,
})

const Location = () => <span data-testid="location">{useLocation().pathname}</span>

const setup = (initial: Notification[], { failDismiss = false } = {}) => {
    let list = initial
    const requests = { readAll: 0, retried: [] as string[] }
    server.use(
        http.get(`${API}/api/v1/notifications`, () => HttpResponse.json(list)),
        http.put(`${API}/api/v1/notifications/read-all`, () => {
            requests.readAll++
            list = list.map((n) => ({ ...n, status: 'read' }))
            return new HttpResponse(null, { status: 200 })
        }),
        http.put(`${API}/api/v1/notifications/dismiss`, async ({ request }) => {
            if (failDismiss) return new HttpResponse('nope', { status: 500 })
            const { id } = (await request.json()) as { id: string }
            list = list.filter((n) => n.id !== id)
            return new HttpResponse(null, { status: 200 })
        }),
        http.put(`${API}/api/v1/notifications/dismiss-all`, () => {
            list = []
            return new HttpResponse(null, { status: 200 })
        }),
        http.put(`${API}/api/v1/podcasts/:id/episodes/download`, ({ params }) => {
            requests.retried.push(params.id as string)
            return new HttpResponse(null, { status: 200 })
        }),
    )
    renderWithProviders(
        <>
            <Routes>
                <Route path="*" element={<Notifications />} />
            </Routes>
            <Location />
        </>,
    )
    const open = async () => {
        await userEvent.click(await screen.findByRole('button', { name: 'Open notifications' }))
        return screen.findByRole('region', { name: 'Notifications' })
    }
    return { open, requests }
}

describe('Notifications', () => {
    it('counts only what is unread, and opening the list marks it read but keeps it', async () => {
        const { open, requests } = setup([
            downloaded('1', 'New episode', 1),
            downloaded('2', 'Seen episode', 2, 'read'),
        ])
        expect(await screen.findByText('1')).toBeInTheDocument()

        const list = await open()
        expect(within(list).getByText('New episode')).toBeInTheDocument()
        expect(within(list).getByText('Seen episode')).toBeInTheDocument()
        expect(within(list).getByText('New')).toBeInTheDocument()
        await waitFor(() => expect(requests.readAll).toBe(1))
        await waitFor(() => expect(screen.queryByText('1')).not.toBeInTheDocument())
    })

    it('shows the podcast and opens the episode', async () => {
        const { open } = setup([downloaded('1', 'Fest & Flauschig <live>', 1)])
        const list = await open()

        expect(within(list).getByText(/Darknet Diaries/)).toBeInTheDocument()
        await userEvent.click(within(list).getByRole('button', { name: 'Fest & Flauschig <live>' }))
        expect(screen.getByTestId('location')).toHaveTextContent('/podcasts/p-dark/episodes/ep-1')
    })

    it('sorts by day, newest first', async () => {
        const { open } = setup([downloaded('old', 'Older episode', 30), downloaded('new', 'Newer episode', 1)])
        const list = await open()

        expect(within(list).getByRole('heading', { name: 'Today' })).toBeInTheDocument()
        expect(within(list).getByRole('heading', { name: /Yesterday|Earlier/ })).toBeInTheDocument()
        const items = within(list).getAllByRole('listitem')
        expect(items[0]).toHaveTextContent('Newer episode')
        expect(items[1]).toHaveTextContent('Older episode')
    })

    it('puts downloads that failed for the same reason together and downloads them again', async () => {
        const reason = 'Bad Request: YouTube needs yt-dlp'
        const { open, requests } = setup([
            failed('a', 'First video', reason, 1),
            failed('b', 'Second video', reason, 1),
            failed('c', 'Other', 'Not Found: 404', 1),
        ])
        const list = await open()

        expect(within(list).getByText('2 downloads failed')).toBeInTheDocument()
        expect(within(list).getByText('YouTube needs yt-dlp')).toBeInTheDocument()
        expect(within(list).getByText('Other')).toBeInTheDocument()

        await userEvent.click(within(list).getByRole('button', { name: 'Download all again' }))
        await waitFor(() => expect(requests.retried.sort()).toEqual(['feed-a', 'feed-b']))
        await waitFor(() => expect(within(list).queryByText('2 downloads failed')).not.toBeInTheDocument())
        expect(within(list).getByText('Other')).toBeInTheDocument()
    })

    it('dismisses one notification, and puts it back when that fails', async () => {
        const { open } = setup([downloaded('1', 'Kept', 1), downloaded('2', 'Gone', 2)], { failDismiss: true })
        const list = await open()
        await userEvent.click(within(list).getAllByRole('button', { name: 'Dismiss notification' })[1] as HTMLElement)

        await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2))
    })

    it('clears all notifications with one request', async () => {
        const { open } = setup([downloaded('1', 'One', 1), downloaded('2', 'Two', 2)])
        await open()
        await userEvent.click(screen.getByRole('button', { name: 'Clear all' }))

        expect(await screen.findByText("You're all caught up.")).toBeInTheDocument()
    })
})

describe('notification times', () => {
    it('reads the server time as UTC', () => {
        expect(parseNotificationTime('2026-12-11 09:11:47.248521035')).toBe(Date.parse('2026-12-11T09:11:47.248Z'))
    })

    it('reads the reason of older failed downloads from their message, so they group too', () => {
        const old = (id: string, name: string): Notification => ({
            ...downloaded(id, `${name} (Bad Request: no yt-dlp)`, 1),
            typeOfMessage: 'DownloadFailed',
            episode: null,
        })
        const [entry] = groupNotifications([old('a', 'One (live)'), old('b', 'Two')])[0]?.entries ?? []
        expect(entry?.kind).toBe('failures')
        if (entry?.kind === 'failures') {
            expect(entry.reason).toBe('Bad Request: no yt-dlp')
            expect(entry.notifications).toHaveLength(2)
        }
    })

    it('makes one failure into an ordinary entry', () => {
        const sections = groupNotifications([failed('a', 'Only', 'reason', 1)])
        expect(sections[0]?.entries[0]?.kind).toBe('single')
    })
})
