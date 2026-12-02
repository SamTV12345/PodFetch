import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aPodcast } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { Podcasts } from './PodcastsPage'

const saved = { ascending: false, filter: 'TITLE', only_favored: false, title: 'day', user_id: 'u1' }

const setup = (podcasts = [aPodcast({ id: 'p1', name: 'Daily', favorites: false })]) => {
    const searches: URLSearchParams[] = []
    server.use(
        apiGet('/api/v1/podcasts/filter', saved),
        apiGet('/api/v1/tags', []),
        http.get(`${API}/api/v1/podcasts/search`, ({ request }) => {
            searches.push(new URL(request.url).searchParams)
            return HttpResponse.json(podcasts)
        }),
    )
    return { searches }
}

describe('Podcasts', () => {
    it('starts from the saved search and order, and searches with them', async () => {
        const { searches } = setup()
        renderWithProviders(<Podcasts />)

        expect(await screen.findByRole('textbox', { name: 'Search' })).toHaveValue('day')
        expect(await screen.findByText('Daily')).toBeInTheDocument()
        // Never a request with defaults first: the server would save them as the filter.
        expect(searches.map((params) => Object.fromEntries(params))).toEqual([
            { title: 'day', order: 'DESC', orderOption: 'TITLE', favoredOnly: 'false' },
        ])
    })

    it('searches once typing pauses', async () => {
        const { searches } = setup()
        renderWithProviders(<Podcasts />)
        const search = await screen.findByRole('textbox', { name: 'Search' })

        await userEvent.clear(search)
        await userEvent.type(search, 'news')

        await waitFor(() => expect(searches.at(-1)?.get('title')).toBe('news'))
        expect(searches.map((params) => params.get('title'))).not.toContain('n')
    })

    it('shows only favorites on the favorites page, even right after unfavoring one', async () => {
        setup([
            aPodcast({ id: 'p1', name: 'Kept', favorites: true }),
            aPodcast({ id: 'p2', name: 'Gone', favorites: false }),
        ])
        renderWithProviders(<Podcasts onlyFavorites />)

        expect(await screen.findByText('Kept')).toBeInTheDocument()
        expect(screen.queryByText('Gone')).not.toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Favorites' })).toBeInTheDocument()
    })
})
