import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Suspense } from 'react'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aUser } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { LocaleBar } from './LocaleBar'
import { TrendingTab } from './tabs'

const categories = [{ podindexId: 9, itunesGenreId: 1301, name: 'Arts' }]

describe('Discover', () => {
    it('shows trending podcasts of the category in the URL, in the user language', async () => {
        const requests: URLSearchParams[] = []
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ language: 'de' })),
            apiGet('/api/v1/discover/categories', categories),
            http.get(`${API}/api/v1/discover/trending`, ({ request }) => {
                requests.push(new URL(request.url).searchParams)
                return HttpResponse.json({ feeds: [{ id: 1, title: 'Kunstpodcast', url: 'https://example.com/feed' }] })
            }),
        )
        renderWithProviders(
            <Suspense>
                <TrendingTab />
            </Suspense>,
            { route: '/discover/trending?category=9' },
        )

        expect(await screen.findByText('Kunstpodcast')).toBeInTheDocument()
        expect(requests[0]?.get('cat')).toBe('9')
        expect(requests[0]?.get('lang')).toBe('de')
    })

    it('saves the region and enables Save only for changes', async () => {
        let saved: unknown
        server.use(
            apiGet('/api/v1/users/{username}', aUser({ country: 'de', language: 'de' })),
            http.put(`${API}/api/v1/users/me/locale`, async ({ request }) => {
                saved = await request.json()
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(
            <Suspense>
                <LocaleBar />
            </Suspense>,
        )

        const save = await screen.findByRole('button', { name: 'Save' })
        expect(save).toBeDisabled()
        await userEvent.click(screen.getByRole('combobox', { name: 'Country' }))
        await userEvent.click(await screen.findByRole('option', { name: 'France' }))
        await userEvent.click(save)

        await waitFor(() => expect(saved).toEqual({ country: 'fr', language: 'de' }))
    })
})
