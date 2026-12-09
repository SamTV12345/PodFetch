import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Suspense } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { API, apiGet } from '../../../test/api'
import { aConfig, aUser } from '../../../test/fixtures'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { LocaleBar } from './LocaleBar'
import { CategoriesTab, ChartsTab, chartCountry, ForYouTab, TrendingTab } from './tabs'

const categories = [{ podindexId: 9, itunesGenreId: 1301, name: 'Arts' }]

const Location = () => {
    const { pathname, search } = useLocation()
    return <span data-testid="location">{pathname + search}</span>
}

describe('Discover', () => {
    it('shows trending podcasts of the category in the URL, in the user language', async () => {
        const requests: URLSearchParams[] = []
        server.use(
            apiGet('/api/v1/sys/config', aConfig({ podindexConfigured: true })),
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

    describe('without a Podcast Index key', () => {
        const chart = (id: string, name: string) => ({ id, name, artist: 'Someone', image: null, genre: 'Technology' })

        it('suggests chart podcasts of the user country and adds them through iTunes', async () => {
            const suggestionRequests: URLSearchParams[] = []
            let added: unknown
            server.use(
                apiGet('/api/v1/sys/config', aConfig({ podindexConfigured: false })),
                apiGet('/api/v1/users/{username}', aUser({ country: 'de' })),
                http.get(`${API}/api/v1/discover/suggestions`, ({ request }) => {
                    suggestionRequests.push(new URL(request.url).searchParams)
                    return HttpResponse.json([chart('42', 'Lage der Nation')])
                }),
                http.get(`${API}/api/v1/discover/for-you`, () => HttpResponse.json([], { status: 500 })),
                http.post(`${API}/api/v1/podcasts/itunes`, async ({ request }) => {
                    added = await request.json()
                    return HttpResponse.json({})
                }),
            )
            renderWithProviders(
                <Suspense>
                    <ForYouTab />
                </Suspense>,
            )

            expect(await screen.findByText('Lage der Nation')).toBeInTheDocument()
            expect(screen.getByText(/Picked from Apple's top charts/)).toBeInTheDocument()
            expect(screen.getByRole('link', { name: 'How to set it up' })).toHaveAttribute(
                'href',
                'https://podfetch-docs.samtv.fyi/podindex.html',
            )
            expect(suggestionRequests[0]?.get('country')).toBe('de')

            await userEvent.click(screen.getByRole('button', { name: 'Add' }))
            await waitFor(() => expect(added).toMatchObject({ trackId: 42 }))
        })

        it('explains that trending needs the key instead of failing', async () => {
            let trendingRequested = false
            server.use(
                apiGet('/api/v1/sys/config', aConfig({ podindexConfigured: false })),
                http.get(`${API}/api/v1/discover/trending`, () => {
                    trendingRequested = true
                    return HttpResponse.json({ feeds: [] })
                }),
            )
            renderWithProviders(
                <Suspense>
                    <TrendingTab />
                </Suspense>,
            )

            expect(await screen.findByText(/Trending podcasts come from Podcast Index/)).toBeInTheDocument()
            expect(trendingRequested).toBe(false)
        })

        it('opens the charts of a category', async () => {
            server.use(
                apiGet('/api/v1/sys/config', aConfig({ podindexConfigured: false })),
                apiGet('/api/v1/discover/categories', categories),
            )
            renderWithProviders(
                <Suspense>
                    <Routes>
                        <Route path="*" element={<CategoriesTab />} />
                    </Routes>
                    <Location />
                </Suspense>,
            )

            await userEvent.click(await screen.findByRole('button', { name: 'Arts' }))
            await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/discover/charts?genre=1301'))
        })

        it('shows the charts of the genre in the URL without asking for a country', async () => {
            const chartRequests: URLSearchParams[] = []
            server.use(
                apiGet('/api/v1/users/{username}', aUser({ country: 'fr' })),
                apiGet('/api/v1/discover/categories', categories),
                http.get(`${API}/api/v1/discover/charts`, ({ request }) => {
                    chartRequests.push(new URL(request.url).searchParams)
                    return HttpResponse.json([chart('7', 'Arts Hebdo')])
                }),
            )
            renderWithProviders(
                <Suspense>
                    <ChartsTab />
                </Suspense>,
                { route: '/discover/charts?genre=1301' },
            )

            expect(await screen.findByText('Arts Hebdo')).toBeInTheDocument()
            expect(chartRequests[0]?.get('country')).toBe('fr')
            expect(chartRequests[0]?.get('genre')).toBe('1301')
        })
    })
})

describe('chartCountry', () => {
    it('prefers the user country, then the browser region, then the US', () => {
        expect(chartCountry('DE', ['en-US'])).toBe('de')
        expect(chartCountry(null, ['fr', 'de-AT', 'en-US'])).toBe('at')
        expect(chartCountry('', ['en'])).toBe('us')
        expect(chartCountry(undefined, ['zh-Hant-TW'])).toBe('us')
    })
})
