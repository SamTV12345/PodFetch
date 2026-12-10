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

// expo-video: a player that only keeps its state, shown as a plain view.
jest.mock('expo-video', () => {
    const { createElement } = require('react')
    const { View } = require('react-native')
    return {
        useVideoPlayer: (source: unknown, setup?: (player: object) => void) => {
            const { useState } = require('react')
            const [player] = useState(() => {
                const state = { source, muted: false, loop: true, currentTime: 0, playing: false }
                const fake = {
                    ...state,
                    play: jest.fn(() => {
                        fake.playing = true
                    }),
                    pause: jest.fn(() => {
                        fake.playing = false
                    }),
                }
                setup?.(fake)
                return fake
            })
            return player
        },
        VideoView: (props: object) => createElement(View, props),
    }
})

// expo-crypto on Node's crypto, so PKCE values are real.
jest.mock('expo-crypto', () => {
    const { createHash, randomBytes } = jest.requireActual('node:crypto')
    return {
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        CryptoEncoding: { BASE64: 'base64', HEX: 'hex' },
        getRandomBytes: (count: number) => new Uint8Array(randomBytes(count)),
        digestStringAsync: async (_algorithm: string, data: string, options?: { encoding?: 'base64' | 'hex' }) =>
            createHash('sha256')
                .update(data)
                .digest(options?.encoding ?? 'hex'),
    }
})

// Reanimated's official mock (no worklet runtime in Node).
jest.mock('react-native-reanimated', () => jest.requireActual('react-native-reanimated/mock'))

// Native views of the skeleton shimmer: plain views are enough to test layout and content.
jest.mock('expo-linear-gradient', () => ({ LinearGradient: jest.requireActual('react-native').View }))
jest.mock('@react-native-masked-view/masked-view', () => jest.requireActual('react-native').View)

// Screens render without a navigator or native safe-area insets.
jest.mock('expo-router', () => jest.requireActual('./router'))
jest.mock(
    'react-native-safe-area-context',
    () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
)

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
    jest.requireMock('expo-router').resetRouter?.()
    const sqlite = jest.requireMock('expo-sqlite')
    sqlite.clearDatabase('podfetch_offline.db')
})

// TanStack Query notifies components after a fetch settles, outside of any test
// interaction; running those notifications inside act() keeps React's
// "not wrapped in act" warnings for real problems.
const { notifyManager } = jest.requireActual('@tanstack/react-query')
const { act: reactAct } = jest.requireActual('react')
notifyManager.setNotifyFunction((notify: () => void) => {
    const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const previous = scope.IS_REACT_ACT_ENVIRONMENT
    scope.IS_REACT_ACT_ENVIRONMENT = true
    try {
        reactAct(notify)
    } finally {
        scope.IS_REACT_ACT_ENVIRONMENT = previous
    }
})
