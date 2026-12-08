// Runs before every test file (jest-expo renders through the native
// React Native preset, so components are tested as they render on a device).

// Icons: a Text carrying the icon name in its testID, so tests can find it.
jest.mock('@expo/vector-icons', () => {
    const { createElement } = require('react')
    const { Text } = require('react-native')
    const icon = ({ name }: { name: string }) => createElement(Text, { testID: `icon-${name}` })
    return { Ionicons: icon, MaterialCommunityIcons: icon }
})

// Real SQLite in memory (node:sqlite), an in-memory file system and a settable network.
jest.mock('expo-sqlite', () => jest.requireActual('./sqlite'))
jest.mock('expo-file-system/legacy', () => jest.requireActual('./fileSystem'))
jest.mock('expo-network', () => jest.requireActual('./network'))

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

// The server: every test declares its answers with mockApi().
global.fetch = jest.requireActual('./api').fetchMock

beforeEach(() => {
    jest.requireActual('./api').resetApi()
    jest.requireMock('expo-file-system/legacy').resetFileSystem()
    jest.requireMock('expo-network').setOnline(true)
    const sqlite = jest.requireMock('expo-sqlite')
    sqlite.clearDatabase('podfetch_offline.db')
})
