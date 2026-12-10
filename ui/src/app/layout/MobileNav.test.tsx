import { screen, within } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { MobileNav } from './MobileNav'
import { SectionLinks } from './QuickLinks'

const inbox = (count: number) => http.get(`${API}/api/v1/episodes/inbox/count`, () => HttpResponse.json({ count }))

describe('MobileNav', () => {
    it('puts the inbox with its count in the bottom bar', async () => {
        server.use(inbox(7))
        renderWithProviders(<MobileNav />, { route: '/home/view' })

        const link = await screen.findByRole('link', { name: /Inbox/ })
        expect(link).toHaveAttribute('href', '/inbox')
        expect(await within(link).findByText('7 new episodes')).toBeInTheDocument()
    })

    it('caps a long count and shows nothing for an empty inbox', async () => {
        server.use(inbox(1625))
        const { unmount } = renderWithProviders(<MobileNav />)
        expect(await screen.findByText('99+')).toBeInTheDocument()
        unmount()

        server.use(inbox(0))
        renderWithProviders(<MobileNav />)
        expect(await screen.findByRole('link', { name: 'Inbox' })).toBeInTheDocument()
        expect(screen.queryByText(/new episode/)).not.toBeInTheDocument()
    })

    it('marks the library on its sub pages', async () => {
        server.use(inbox(0))
        renderWithProviders(<MobileNav />, { route: '/favorites' })
        expect(await screen.findByRole('link', { name: 'Library' })).toHaveClass('font-semibold')
        expect(screen.getByRole('link', { name: 'Home' })).not.toHaveClass('font-semibold')
    })
})

describe('SectionLinks', () => {
    it('offers the other listening pages on the home page', () => {
        renderWithProviders(<SectionLinks />, { route: '/home/view' })
        const nav = screen.getByRole('navigation', { name: 'Listen' })
        expect(within(nav).getByRole('link', { name: 'Latest Episodes' })).toHaveAttribute('href', '/timeline')
        expect(within(nav).getByRole('link', { name: 'Waiting list' })).toHaveAttribute('href', '/waiting-list')
    })

    it('offers the library pages there and none on a detail page', () => {
        const { unmount } = renderWithProviders(<SectionLinks />, { route: '/tags' })
        expect(screen.getByRole('link', { name: 'Favorites' })).toHaveAttribute('href', '/favorites')
        unmount()

        renderWithProviders(<SectionLinks />, { route: '/podcasts/42/episodes' })
        expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    })
})
