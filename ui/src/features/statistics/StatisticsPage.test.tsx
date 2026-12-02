import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { formatDuration } from './format'
import { StatisticsPage } from './StatisticsPage'

const stats = {
    listenedPodcasts: 2,
    listenedEpisodes: 7,
    totalListenedSeconds: 7500,
    topPodcasts: [
        { podcastId: 'p1', podcastName: 'Daily', imageUrl: '/d.jpg', listenedEpisodes: 5, listenedSeconds: 3600 },
    ],
    activeWeekdays: [
        { dayIndex: 0, weekday: 'monday', listenedSeconds: 3600 },
        { dayIndex: 1, weekday: 'tuesday', listenedSeconds: 0 },
    ],
}

describe('StatisticsPage', () => {
    it('formats durations', () => {
        expect(formatDuration(7500)).toBe('2h 5m')
        expect(formatDuration(59)).toBe('0m')
        expect(formatDuration(-5)).toBe('0m')
    })

    it('shows the overview and asks again for a date range', async () => {
        const requests: URLSearchParams[] = []
        server.use(
            http.get(`${API}/api/v1/stats/overview`, ({ request }) => {
                requests.push(new URL(request.url).searchParams)
                return HttpResponse.json(stats)
            }),
        )
        renderWithProviders(<StatisticsPage />)

        expect(await screen.findByText('Daily')).toBeInTheDocument()
        expect(screen.getByText('2h 5m')).toBeInTheDocument()
        expect(screen.getByText('Monday')).toBeInTheDocument()
        expect(requests[0]?.toString()).toBe('')

        await userEvent.type(screen.getByLabelText('From'), '2026-01-01')
        await waitFor(() => expect(requests.at(-1)?.get('from')).toBe('2026-01-01'))
    })
})
