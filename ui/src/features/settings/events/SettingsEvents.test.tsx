import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../../test/api'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import { SettingsEvents } from './SettingsEvents'

const delivery = {
    aggregateId: 'a1',
    attempts: 5,
    eventId: 'e1',
    eventSeq: 42,
    eventType: 'EpisodeDownloaded',
    eventVersion: 1,
    handler: 'webhook',
    lastError: 'timeout',
    nextAttemptAt: '2026-01-01T00:00:00Z',
    occurredAt: '2026-01-01T00:00:00Z',
    payload: {},
    status: 'dead',
    updatedAt: '2026-01-01T00:00:00Z',
}

describe('SettingsEvents', () => {
    it('lists dead deliveries first and retries one', async () => {
        const requests: string[] = []
        server.use(
            http.get(`${API}/api/v1/events/stats`, () =>
                HttpResponse.json({ dead: 1, failed: 0, pending: 0, processing: 0, done: 3 }),
            ),
            http.get(`${API}/api/v1/events/deliveries`, ({ request }) => {
                requests.push(`list ${new URL(request.url).searchParams.get('status')}`)
                return HttpResponse.json([delivery])
            }),
            http.post(`${API}/api/v1/events/deliveries/:seq/:handler/retry`, ({ params }) => {
                requests.push(`retry ${params.seq} ${params.handler}`)
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<SettingsEvents />)

        const row = (await screen.findByText('webhook')).closest('tr') as HTMLElement
        expect(within(row).getByText('timeout')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /Dead/ })).toHaveAttribute('aria-pressed', 'true')

        await userEvent.click(within(row).getByRole('button', { name: 'Retry' }))

        await waitFor(() => expect(requests).toEqual(['list dead', 'retry 42 webhook', 'list dead']))
    })
})
