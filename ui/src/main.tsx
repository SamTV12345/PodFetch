import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import '@fontsource-variable/geist'
import '@fontsource-variable/source-serif-4'
import './index.css'
import { applyThemeToDOM } from '@/lib/theme'
import { AppProviders } from './app/AppProviders'
import { bootstrapAuth } from './app/bootstrapAuth'
import { registerPwaServiceWorker } from './app/pwa'
import { router } from './app/router'

applyThemeToDOM()
registerPwaServiceWorker()

const shouldRender = await bootstrapAuth((path) => router.navigate(path, { replace: true }))

if (shouldRender) {
    createRoot(document.getElementById('root') as HTMLElement).render(
        <StrictMode>
            <AppProviders>
                <RouterProvider router={router} />
            </AppProviders>
        </StrictMode>,
    )
}
