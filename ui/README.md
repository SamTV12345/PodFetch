# UI frontend for Podfetch

## Features

- Search and download podcasts
- Listen to podcasts

## Development

```sh
pnpm install
pnpm dev          # Vite dev server, proxies the API to http://localhost:8000
pnpm lint         # Biome (correctness, React hooks, accessibility)
pnpm test         # unit and component tests (Vitest)
pnpm e2e          # end-to-end tests (Playwright)
```

### Writing component tests

Component tests live next to the component (`Foo.tsx` → `Foo.test.tsx`) and
use [Testing Library](https://testing-library.com/docs/react-testing-library/intro/):
query by role and accessible name, the way a user finds things.

- `renderWithProviders(ui, { route })` (`test/render.tsx`) renders with a
  fresh query client, the router and i18n (English).
- The API is mocked with [MSW](https://mswjs.io/). Unhandled requests fail
  the test, so each test declares what the server answers:

    ```tsx
    server.use(apiGet('/api/v1/users/{username}', aUser({ role: 'admin' })))
    ```

    `apiGet` (`test/api.ts`) checks the response body against the OpenAPI
    schema; `test/fixtures.ts` has builders for common objects.
