import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),
        },
    },
    test: {
        environment: 'jsdom',
        // The CI machine builds Rust at the same time and is then many times slower than a desktop.
        testTimeout: 60_000,
        environmentOptions: {
            // The app derives its API base URL from the location (see utils/http.ts).
            jsdom: { url: 'http://localhost:3000/ui/' },
        },
        setupFiles: ['./test/setup.ts'],
        // e2e/ contains playwright specs with their own runner (pnpm run e2e).
        exclude: ['e2e/**', 'node_modules/**'],
        coverage: {
            provider: 'v8',
            include: ['src/**'],
            // Generated shadcn components and translation files are not ours to test.
            exclude: ['src/components/ui/**', 'src/language/**', '**/*.test.*', 'src/main.tsx', 'src/vite-env.d.ts'],
            reporter: ['text-summary', 'html'],
            // A floor, not a goal: CI fails when coverage drops below it. Raise it as tests are added.
            thresholds: { statements: 70, branches: 58, functions: 63, lines: 70 },
        },
    },
})
