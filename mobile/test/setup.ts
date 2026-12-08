// Runs before every test file (jest-expo renders through the native
// React Native preset, so components are tested as they render on a device).

// Icons: a Text carrying the icon name in its testID, so tests can find it.
jest.mock('@expo/vector-icons', () => {
    const { createElement } = require('react')
    const { Text } = require('react-native')
    const icon = ({ name }: { name: string }) => createElement(Text, { testID: `icon-${name}` })
    return { Ionicons: icon, MaterialCommunityIcons: icon }
})

// SQLite backs the persisted store: an in-memory key/value table is enough.
jest.mock('expo-sqlite', () => {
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

jest.mock('expo-audio', () => ({}))

// Every component translates; return the key so tests stay language independent.
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) =>
            options && 'count' in options ? `${key}:${options.count}` : key,
        i18n: { language: 'en' },
    }),
    initReactI18next: { type: '3rdParty', init: () => {} },
}))
