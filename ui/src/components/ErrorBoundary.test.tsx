import { render, screen } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouteError } from '@/app/RouteError'
import i18n from '@/language/i18n'
import { ErrorBoundary } from './ErrorBoundary'
import { isOutdatedBuild } from './ErrorScreen'

const Broken = (): never => {
    throw new Error('kaputt')
}

beforeEach(() => {
    // React logs caught render errors; they are expected here.
    vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('error handling', () => {
    it('shows an error screen with the details instead of a blank page', () => {
        render(
            <I18nextProvider i18n={i18n}>
                <ErrorBoundary>
                    <Broken />
                </ErrorBoundary>
            </I18nextProvider>,
        )
        expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
        expect(screen.getByText('kaputt')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument()
    })

    it('keeps the layout when only a page fails', async () => {
        const router = createMemoryRouter(
            [
                {
                    path: '/',
                    element: (
                        <>
                            <nav>Sidebar</nav>
                            <Outlet />
                        </>
                    ),
                    errorElement: <RouteError />,
                    children: [{ errorElement: <RouteError />, children: [{ path: 'broken', element: <Broken /> }] }],
                },
            ],
            { initialEntries: ['/broken'] },
        )
        render(
            <I18nextProvider i18n={i18n}>
                <RouterProvider router={router} />
            </I18nextProvider>,
        )
        expect(await screen.findByRole('alert')).toHaveTextContent('kaputt')
        expect(screen.getByText('Sidebar')).toBeInTheDocument()
    })

    it('recognizes page chunks that vanished with a deploy', () => {
        expect(isOutdatedBuild(new TypeError('Failed to fetch dynamically imported module: /ui/assets/x.js'))).toBe(
            true,
        )
        expect(isOutdatedBuild(new Error('kaputt'))).toBe(false)
    })
})
