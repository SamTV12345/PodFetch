import { cleanup } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
    cleanup()
})

// Icons: a plain element carrying the icon name, so tests can find it.
vi.mock('@expo/vector-icons', () => {
    const icon = ({ name }: { name: string }) => createElement('span', { 'data-icon': name })
    return { Ionicons: icon, MaterialCommunityIcons: icon }
})

// SQLite backs the persisted store: an in-memory key/value table is enough.
vi.mock('expo-sqlite', () => {
    const rows = new Map<string, string>()
    return {
        openDatabaseSync: () => ({
            execSync: () => {},
            getFirstSync: (_sql: string, [name]: [string]) => (rows.has(name) ? { value: rows.get(name) } : null),
            runSync: (sql: string, params: string[]) => {
                if (sql.startsWith('DELETE')) rows.delete(params[0])
                else rows.set(params[0], params[1])
            },
        }),
    }
})

vi.mock('expo-audio', () => ({}))

// Every component translates; return the key so tests stay language independent.
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) =>
            options && 'count' in options ? `${key}:${options.count}` : key,
        i18n: { language: 'en' },
    }),
    initReactI18next: { type: '3rdParty', init: () => {} },
}))

// jsdom has no matchMedia; react-native-web's useColorScheme asks for it.
Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
    }),
})
