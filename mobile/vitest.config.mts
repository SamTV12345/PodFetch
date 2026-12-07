import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * Unit and component tests without a device. Components render through
 * react-native-web in jsdom; native-only modules (fonts, SQLite, audio)
 * are mocked in test/setup.ts. Native rendering itself is not covered here.
 */
export default defineConfig({
    resolve: {
        alias: [
            { find: /^react-native$/, replacement: 'react-native-web' },
            { find: /^@\//, replacement: `${root}/` },
        ],
    },
    define: {
        __DEV__: 'true',
    },
    test: {
        environment: 'jsdom',
        setupFiles: ['./test/setup.ts'],
        // The theme test reads the web UI's tokens; other CSS stays stubbed.
        css: { include: [/ui\/src\/index\.css/] },
        include: ['**/*.test.{ts,tsx}'],
        exclude: ['node_modules/**', 'android/**', 'ios/**', '.expo/**'],
        server: {
            deps: {
                // These ship untranspiled JSX/Flow or ESM that Node can't load directly.
                inline: [/react-native-web/, /@expo\/vector-icons/, /expo-/],
            },
        },
    },
})
