/** expo-router without a navigator: navigation calls are recorded, route params are set per test. */
const { createElement } = require('react')

export const router = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    dismissAll: jest.fn(),
    canGoBack: jest.fn(() => true),
    setParams: jest.fn(),
}

export const useRouter = () => router
export const useLocalSearchParams = jest.fn(() => ({}))
export const useGlobalSearchParams = jest.fn(() => ({}))
export const useSegments = jest.fn(() => [])
export const usePathname = jest.fn(() => '/')
export const useFocusEffect = (effect: () => undefined | (() => void)) => {
    const { useEffect } = require('react')
    useEffect(effect, [])
}
export const Link = ({ children }: { children: unknown }) => children
export const Redirect = ({ href }: { href: string }) => createElement('Redirect', { href })
const Screen = () => null
export const Stack = Object.assign(({ children }: { children: unknown }) => children ?? null, { Screen })
export const Tabs = Object.assign(({ children }: { children: unknown }) => children ?? null, { Screen })

export const resetRouter = () => {
    for (const fn of Object.values(router)) fn.mockClear()
    useLocalSearchParams.mockReturnValue({})
    useSegments.mockReturnValue([])
}
