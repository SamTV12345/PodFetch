import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import i18n from '../src/language/i18n'
import { server } from './msw/server'

// Listen before any test module is imported: the API client keeps a
// reference to `fetch` from the moment `utils/http.ts` is loaded, so the
// interception must already be in place then. Every request a test makes
// must be answered by a handler it declares.
server.listen({ onUnhandledFrame: 'error' })

// findBy*/waitFor give up after 1 s by default. On the CI pod (a few shared
// CPUs, 74 jsdom environments, coverage on) a page needs longer than that to
// render, so 11 tests failed there while all pass locally. A test that passes
// is not slowed down by a higher limit; only a real failure takes longer.
configure({ asyncUtilTimeout: 10_000 })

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
