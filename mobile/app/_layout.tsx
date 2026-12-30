import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold } from '@expo-google-fonts/geist'
import { SourceSerif4_600SemiBold } from '@expo-google-fonts/source-serif-4'
import { useFonts } from 'expo-font'
import { router, Stack, useSegments } from 'expo-router'
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router/react-navigation'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import '../i18n/i18n'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import 'react-native-reanimated'

import { AudioPlayer } from '@/components/AudioPlayer'
import { AudioProvider } from '@/components/AudioProvider'
import { fonts } from '@/constants/theme'
import { useAuthRefresh } from '@/hooks/useAuthRefresh'
import { useCarConnection } from '@/hooks/useCarConnection'
import { useCastSessionPolling } from '@/hooks/useCastSession'
import { useIsAudioPlayerShown } from '@/hooks/useIsAudioPlayerShown'
import { useAutoSync } from '@/hooks/useSync'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync()

const queryClient = new QueryClient()

// By default query results reach the components through setTimeout, which
// Android does not run while the app is in the background. The next episode
// looks up what it plays from there.
notifyManager.setScheduler(queueMicrotask)

const CastSessionWatcher = () => {
    useCastSessionPolling()
    return null
}

export default function RootLayout() {
    const isAudioPlayerShown = useIsAudioPlayerShown()
    const segments = useSegments()
    const serverUrl = useStore((state) => state.serverUrl)
    const { t } = useTranslation()
    const theme = useTheme()
    const { colors } = theme
    useAutoSync(30000)

    useAuthRefresh()
    useCarConnection()

    const [loaded] = useFonts({
        SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
        Geist_400Regular,
        Geist_500Medium,
        Geist_600SemiBold,
        Geist_700Bold,
        SourceSerif4_600SemiBold,
    })

    useEffect(() => {
        if (loaded) {
            SplashScreen.hideAsync()
        }
    }, [loaded])

    // The window behind the screens shows during transitions: keep it on paper/night.
    useEffect(() => {
        SystemUI.setBackgroundColorAsync(colors.background).catch(() => {})
    }, [colors.background])

    useEffect(() => {
        if (!loaded) return

        const inServerSetup = segments[0] === 'server-setup'

        if (!serverUrl && !inServerSetup) {
            router.replace('/server-setup')
        } else if (serverUrl && inServerSetup) {
            router.replace('/(tabs)')
        }
    }, [serverUrl, segments, loaded])

    const baseTheme = theme.scheme === 'dark' ? DarkTheme : DefaultTheme
    const navigationTheme = {
        ...baseTheme,
        dark: theme.scheme === 'dark',
        colors: {
            ...baseTheme.colors,
            primary: colors.primary,
            background: colors.background,
            card: colors.background,
            text: colors.foreground,
            border: colors.border,
            notification: colors.primary,
        },
    }

    // Native headers of the settings sub-pages: flat, on the page background, serif title.
    const subPageOptions = {
        headerBackTitle: t('more'),
        headerStyle: { backgroundColor: colors.background },
        // Expo Router 58 lets the content run under the header on iOS 26 and later.
        headerTransparent: false,
        headerShadowVisible: false,
        headerTintColor: colors.foreground,
        headerTitleStyle: { fontFamily: fonts.heading, fontSize: 18, color: colors.foreground },
        contentStyle: { backgroundColor: colors.background },
    }

    if (!loaded) {
        return null
    }

    return (
        <QueryClientProvider client={queryClient}>
            <ThemeProvider value={navigationTheme}>
                <AudioProvider>
                    <CastSessionWatcher />
                    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
                        <Stack.Screen name="server-setup" options={{ headerShown: false }} />
                        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                        <Stack.Screen name="+not-found" options={subPageOptions} />
                        <Stack.Screen name="podcasts/[id]/info" options={{ headerShown: false }} />
                        <Stack.Screen name="podcasts/[id]/details" options={{ headerShown: false }} />
                        <Stack.Screen name="episodes/[id]/index" options={{ headerShown: false }} />
                        <Stack.Screen name="playlists/index" options={{ headerShown: false }} />
                        <Stack.Screen name="playlists/[id]" options={{ headerShown: false }} />
                        <Stack.Screen name="player" options={{ headerShown: false, presentation: 'modal' }} />
                        <Stack.Screen name="search" options={{ headerShown: false }} />
                        <Stack.Screen name="downloads" options={{ headerShown: false }} />
                        <Stack.Screen name="users" options={{ ...subPageOptions, title: t('users') }} />
                        <Stack.Screen name="invites" options={{ ...subPageOptions, title: t('invites') }} />
                        <Stack.Screen name="add-podcast" options={{ ...subPageOptions, title: t('add-podcast') }} />
                        <Stack.Screen name="cast-devices" options={{ ...subPageOptions, title: t('cast-devices') }} />
                        <Stack.Screen
                            name="managePodcasts"
                            options={{ ...subPageOptions, title: t('manage-podcasts') }}
                        />
                    </Stack>
                    {isAudioPlayerShown && <AudioPlayer />}
                </AudioProvider>
                <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
            </ThemeProvider>
        </QueryClientProvider>
    )
}
