import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, View } from 'react-native'
import WebView from 'react-native-webview'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Card } from '@/components/ui/Card'
import { LoadingView } from '@/components/ui/Feedback'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'

export default function PodcastInfoScreen() {
    const { id } = useLocalSearchParams()
    const { t } = useTranslation()
    const { colors } = useTheme()
    const serverUrl = useStore((state) => state.serverUrl)
    const [height, setHeight] = useState(120)
    const { data, isLoading } = $api.useQuery(
        'get',
        '/api/v1/podcasts/{id}',
        {
            params: {
                path: {
                    id: id as string,
                },
            },
        },
        {
            enabled: !!serverUrl,
        },
    )

    // The summary is HTML (links, paragraphs): render it in the theme's colors.
    const html = data
        ? `
        <html><head><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>
            body { margin: 0; color: ${colors.foreground}; background: transparent; font-size: 16px; line-height: 1.55;
                   font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
            a { color: ${colors.foreground}; }
            p { margin: 0 0 12px; }
            img { max-width: 100%; height: auto; }
        </style></head>
        <body>${data.summary ?? ''}
        <script>
            const post = () => window.ReactNativeWebView.postMessage(String(document.body.scrollHeight));
            window.addEventListener('load', post); new ResizeObserver(post).observe(document.body);
        </script></body></html>`
        : ''

    return (
        <Screen>
            <ScreenHeader title={data?.name} />
            {isLoading || !data ? (
                <LoadingView />
            ) : (
                <ScrollView
                    overScrollMode="never"
                    contentContainerStyle={{ padding: SCREEN_PADDING, paddingBottom: 110, gap: 14 }}
                >
                    <AppText variant="display" accessibilityRole="header">
                        {t('about')}
                    </AppText>
                    {data.author && <AppText tone="muted">{data.author}</AppText>}
                    <Card>
                        {data.summary ? (
                            <View style={{ height }}>
                                <WebView
                                    originWhitelist={['*']}
                                    source={{ html }}
                                    style={{ backgroundColor: 'transparent' }}
                                    scrollEnabled={false}
                                    onMessage={(e) => {
                                        const next = Number(e.nativeEvent.data)
                                        if (Number.isFinite(next) && next > 0) setHeight(next)
                                    }}
                                />
                            </View>
                        ) : (
                            <AppText tone="muted">{t('no-description')}</AppText>
                        )}
                    </Card>
                </ScrollView>
            )}
        </Screen>
    )
}
