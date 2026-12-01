import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { $api } from '@/lib/http'
import { API, apiGet } from '../../../test/api'
import { aPodcast } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { PodcastCard } from './PodcastCard'

/** The card as the podcasts page shows it: fed from the cached list it updates. */
const CachedCards = () => {
    const podcasts = $api.useQuery('get', '/api/v1/podcasts').data ?? []
    return podcasts.map((podcast) => <PodcastCard key={podcast.id} podcast={podcast} />)
}

const news = { id: 't1', name: 'News', color: 'Green', user_id: 'admin', created_at: '2026-01-01T00:00:00Z' }

const setup = ({ failFavorite = false } = {}) => {
    const requests: string[] = []
    server.use(
        apiGet('/api/v1/podcasts', [aPodcast({ id: 'p1', name: 'Daily', favorites: false, tags: [] })]),
        apiGet('/api/v1/tags', [news]),
        http.put(`${API}/api/v1/podcasts/favored`, () => {
            requests.push('favored')
            return failFavorite ? new HttpResponse('nope', { status: 500 }) : HttpResponse.json(true)
        }),
        http.post(`${API}/api/v1/tags`, async ({ request }) => {
            const { name } = (await request.json()) as { name: string }
            requests.push(`create ${name}`)
            return HttpResponse.json({ ...news, id: 't2', name })
        }),
        http.post(`${API}/api/v1/tags/:tag/:podcast`, ({ params }) => {
            requests.push(`assign ${params.tag}`)
            return new HttpResponse(null, { status: 200 })
        }),
    )
    renderWithProviders(<CachedCards />)
    return { requests }
}

describe('PodcastCard', () => {
    it('marks a podcast as favorite right away', async () => {
        const { requests } = setup()
        await userEvent.click(await screen.findByRole('button', { name: 'Add to favorites' }))

        expect(screen.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute('aria-pressed', 'true')
        expect(requests).toEqual(['favored'])
    })

    it('takes the favorite back when saving it fails', async () => {
        setup({ failFavorite: true })
        await userEvent.click(await screen.findByRole('button', { name: 'Add to favorites' }))

        expect(await screen.findByRole('button', { name: 'Add to favorites' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('assigns an existing tag and creates a new one', async () => {
        const { requests } = setup()
        await userEvent.click(await screen.findByRole('button', { name: 'Tags' }))
        const popover = await screen.findByRole('dialog')

        await userEvent.click(await within(popover).findByRole('checkbox', { name: 'News' }))
        const field = within(popover).getByRole('textbox', { name: 'Add tag' })
        // Names are compared without case: "news" is taken.
        await userEvent.type(field, 'news')
        expect(within(popover).getByRole('button', { name: 'Add tag' })).toBeDisabled()
        await userEvent.clear(field)
        await userEvent.type(field, 'Tech{Enter}')

        await waitFor(() => expect(requests).toEqual(['assign t1', 'create Tech', 'assign t2']))
        expect(field).toHaveValue('')
        expect(await within(popover).findByRole('checkbox', { name: 'Tech' })).toBeChecked()
        expect(screen.getAllByText('News').length).toBeGreaterThan(1)
    })
})
