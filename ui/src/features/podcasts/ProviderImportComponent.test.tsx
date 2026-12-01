import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { apiGet } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { AddTypes } from './AddTypes'
import { ProviderImportComponent } from './ProviderImportComponent'

describe('ProviderImportComponent', () => {
    it('searches iTunes once the user stops typing', async () => {
        const searches: string[] = []
        server.use(
            apiGet('/api/v1/podcasts/{type_of}/{podcast}/search', (params) => {
                searches.push(params.podcast ?? '')
                return {
                    resultCount: 1,
                    results: [
                        {
                            collectionId: 42,
                            genreIds: [],
                            genres: [],
                            trackViewUrl: 'https://example.com/rust',
                            collectionName: 'Rust in Production',
                            artistName: 'Corrode',
                            trackId: 42,
                            artworkUrl600: 'https://example.com/cover.jpg',
                        },
                    ],
                }
            }),
        )
        renderWithProviders(<ProviderImportComponent selectedSearchType={AddTypes.ITUNES} />)

        await userEvent.type(screen.getByPlaceholderText('Search podcast'), 'rust')

        expect(await screen.findByText('Rust in Production', {}, { timeout: 2000 })).toBeInTheDocument()
        expect(screen.getByText('Corrode')).toBeInTheDocument()
        expect(searches).toEqual(['rust'])
    })

    it('does not search for an empty term', async () => {
        const searches: string[] = []
        server.use(
            apiGet('/api/v1/podcasts/{type_of}/{podcast}/search', (params) => {
                searches.push(params.podcast ?? '')
                return { resultCount: 0, results: [] }
            }),
        )
        renderWithProviders(<ProviderImportComponent selectedSearchType={AddTypes.ITUNES} />)

        await userEvent.type(screen.getByPlaceholderText('Search podcast'), '   ')
        await new Promise((resolve) => setTimeout(resolve, 700))

        expect(searches).toEqual([])
    })
})
