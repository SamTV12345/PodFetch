import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Toaster } from '@/components/ui/sonner'
import i18n from '@/language/i18n'
import { queryClient } from './queryClient'

/** Everything the app runs inside, outermost first. */
export const AppProviders = ({ children }: { children: ReactNode }) => (
    <I18nextProvider i18n={i18n}>
        <ErrorBoundary>
            <QueryClientProvider client={queryClient}>
                {children}
                <Toaster position="bottom-right" richColors closeButton />
            </QueryClientProvider>
        </ErrorBoundary>
    </I18nextProvider>
)
