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
        environmentOptions: {
            // The app derives its API base URL from the location (see utils/http.ts).
            jsdom: { url: 'http://localhost:3000/ui/' },
        },
        setupFiles: ['./test/setup.ts'],
        // e2e/ contains playwright specs with their own runner (pnpm run e2e).
        exclude: ['e2e/**', 'node_modules/**'],
    },
})
