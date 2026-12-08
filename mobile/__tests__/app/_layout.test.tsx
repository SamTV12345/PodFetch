import { render } from '@testing-library/react-native'
import { router, useSegments } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import RootLayout from '@/app/_layout'
import { useStore } from '@/store/store'

// The root layout only decides where the user may be; the screens are tested on their own.
const mockFontsLoaded = { value: true }
jest.mock('expo-font', () => ({ useFonts: () => [mockFontsLoaded.value] }))
jest.mock('@expo-google-fonts/geist', () => ({}))
jest.mock('@expo-google-fonts/source-serif-4', () => ({}))
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }))
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => {}) }))
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }))
jest.mock('expo-router/react-navigation', () => ({
    DarkTheme: { colors: {} },
    DefaultTheme: { colors: {} },
    ThemeProvider: ({ children }: { children: unknown }) => children,
}))
jest.mock('@/components/AudioProvider', () => ({ AudioProvider: ({ children }: { children: unknown }) => children }))
// The layout's own query client would keep a 5-minute GC timer alive after the tests.
jest.mock('@tanstack/react-query', () => {
    const actual = jest.requireActual('@tanstack/react-query')
    class QueryClient extends actual.QueryClient {
        constructor() {
            super({ defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } } })
        }
    }
    return { ...actual, QueryClient }
})
jest.mock('@/hooks/useSync', () => ({ useAutoSync: jest.fn() }))

beforeEach(() => {
    mockFontsLoaded.value = true
    useStore.setState({ serverUrl: null, authType: 'none', podcastEpisodeRecord: undefined })
})

it('sends a first start to the server setup', async () => {
    jest.mocked(useSegments).mockReturnValue(['(tabs)'] as never)

    await render(<RootLayout />)

    expect(router.replace).toHaveBeenCalledWith('/server-setup')
    expect(SplashScreen.hideAsync).toHaveBeenCalled()
})

it('leaves the setup once a server is connected', async () => {
    useStore.setState({ serverUrl: 'https://pod.example' })
    jest.mocked(useSegments).mockReturnValue(['server-setup'] as never)

    await render(<RootLayout />)

    expect(router.replace).toHaveBeenCalledWith('/(tabs)')
})

it('lets a connected user stay where they are', async () => {
    useStore.setState({ serverUrl: 'https://pod.example' })
    jest.mocked(useSegments).mockReturnValue(['podcasts', '[id]'] as never)

    await render(<RootLayout />)

    expect(router.replace).not.toHaveBeenCalled()
})

it('waits for the fonts before routing, behind the splash screen', async () => {
    mockFontsLoaded.value = false
    jest.mocked(useSegments).mockReturnValue(['(tabs)'] as never)

    await render(<RootLayout />)

    expect(router.replace).not.toHaveBeenCalled()
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled()
})
