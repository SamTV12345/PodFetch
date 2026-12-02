# UI frontend for Podfetch

## Features

- Search and download podcasts
- Listen to podcasts

## Development

```sh
pnpm install
pnpm dev          # Vite dev server, proxies the API to http://localhost:8000
pnpm lint         # Biome: formatting, import order, correctness, React hooks, accessibility
pnpm format       # fix formatting, import order and safe lint findings
pnpm typecheck    # TypeScript for the app and for the build/test configs
pnpm test         # unit and component tests (Vitest)
pnpm test:coverage  # the same with coverage; CI fails below the floor in vitest.config.ts
pnpm e2e          # end-to-end tests (Playwright)
pnpm size         # after a build: JavaScript loaded before the first page, against its budget
```

Formatting is Biome's job (4 spaces, single quotes, no semicolons); run
`pnpm format` before committing, CI runs `pnpm lint` and fails on any finding.
Production builds run the React Compiler, so components don't need manual
`useMemo`/`useCallback` for performance. Pages, translations other than
English and socket.io load on demand; `pnpm size` (also in CI) keeps the first
load within its budget.

### Project structure

```
src/
  app/            shell: providers, route config, error screens, layout, server events, PWA
  features/       one folder per area, with its pages, components, API hooks and store
    auth/  player/  podcasts/  episodes/  playlists/  discover/
    settings/  admin/  profile/  notifications/  tags/  statistics/
  components/     shared building blocks (buttons, inputs, dialogs, icons)
    ui/           shadcn components (generated, `pnpm dlx shadcn add …`)
  hooks/          shared hooks (keyboard shortcuts, debounced values, route params)
  lib/            framework-free helpers: API client, query keys, toasts, time, HTML sanitizing
  language/       translations
```

A feature imports shared code through `@/…` and its own files relatively;
features don't reach into each other's internals except for their public
pieces (e.g. `@/features/player/usePlayback`).

### State

- **Server data** lives in the TanStack Query cache, read with the typed
  `$api` hooks. Changes go through mutation hooks; helpers like
  `updateEpisode` patch an object everywhere it is cached.
- **Client state** that several parts share (player, layout) lives in small
  Zustand stores. They hold ids and UI state, never copies of server data:
  the player queue keeps episode ids, the episodes are in the query cache.
- **Dependencies** come from providers: `AppProviders` (i18n, error boundary,
  query client) around the router, `PlayerProvider` (the media element)
  around the layout. Start playback with `usePlayback()`.

### Writing component tests

Component tests live next to the component (`Foo.tsx` → `Foo.test.tsx`) and
use [Testing Library](https://testing-library.com/docs/react-testing-library/intro/):
query by role and accessible name, the way a user finds things.

- `renderWithProviders(ui, { route })` (`test/render.tsx`) renders with a
  fresh query client, the router, i18n (English) and the player.
- The API is mocked with [MSW](https://mswjs.io/). Unhandled requests fail
  the test, so each test declares what the server answers:

    ```tsx
    server.use(apiGet('/api/v1/users/{username}', aUser({ role: 'admin' })))
    ```

    `apiGet` (`test/api.ts`) checks the response body against the OpenAPI
    schema; `test/fixtures.ts` has builders for common objects.
