import React from 'react'
import ReactDOM from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import i18n from '@/language/i18n'
import { router } from './App'
import '@fontsource-variable/geist'
import '@fontsource-variable/source-serif-4'
import './index.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { registerPwaServiceWorker } from '@/app/pwa'
import { queryClient } from '@/app/socket'
import { applyThemeToDOM } from '@/lib/theme'
import { bootstrapAuth } from './app/bootstrapAuth'

applyThemeToDOM()
registerPwaServiceWorker()

const shouldRender = await bootstrapAuth((path) => router.navigate(path, { replace: true }))

if (shouldRender) {
    ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
        <React.StrictMode>
            <QueryClientProvider client={queryClient}>
                <I18nextProvider i18n={i18n}>
                    <RouterProvider router={router} />
                    <Toaster position="bottom-right" richColors closeButton />
                </I18nextProvider>
            </QueryClientProvider>
        </React.StrictMode>,
    )
}
