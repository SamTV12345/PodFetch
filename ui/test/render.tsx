import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type RenderOptions, render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter } from 'react-router-dom'
import { PlayerProvider } from '../src/features/player/PlayerProvider'
import i18n from '../src/language/i18n'

type Options = RenderOptions & {
    /** The route the component is rendered at. */
    route?: string
}

/**
 * Renders `ui` with everything the app provides: a fresh query client (no
 * retries, no shared cache between tests), the router, i18n and the player.
 */
export const renderWithProviders = (ui: ReactElement, { route = '/', ...options }: Options = {}) => {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
            mutations: { retry: false },
        },
    })
    // biome-ignore lint/correctness/noComponentHookFactories: one wrapper per render, around that render's own query client
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <I18nextProvider i18n={i18n}>
                <MemoryRouter initialEntries={[route]}>
                    <PlayerProvider>{children}</PlayerProvider>
                </MemoryRouter>
            </I18nextProvider>
        </QueryClientProvider>
    )
    return { queryClient, ...render(ui, { wrapper: Wrapper, ...options }) }
}
