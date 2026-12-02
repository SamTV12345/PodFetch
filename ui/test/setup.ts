import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import i18n from '../src/language/i18n'
import { server } from './msw/server'

// Listen before any test module is imported: the API client keeps a
// reference to `fetch` from the moment `utils/http.ts` is loaded, so the
// interception must already be in place then. Every request a test makes
// must be answered by a handler it declares.
server.listen({ onUnhandledFrame: 'error' })

// jsdom has no layout, so no ResizeObserver; components only need it to exist.
globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
}

beforeAll(async () => {
    await i18n.changeLanguage('en')
})

afterEach(() => {
    cleanup()
    server.resetHandlers()
    localStorage.clear()
    sessionStorage.clear()
})

afterAll(() => server.close())

// jsdom does not lay out, so it has no scrolling either.
Element.prototype.scrollIntoView ??= () => {}
