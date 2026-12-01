import { setupServer } from 'msw/node'

/** The mock API. Tests add the handlers they need with `server.use(...)`. */
export const server = setupServer()
