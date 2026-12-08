import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Image, ScrollView, StyleSheet, View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { Card, Divider } from '@/components/ui/Card'
import { Badge, EmptyState, LoadingView } from '@/components/ui/Feedback'
import { radius, SCREEN_PADDING, type ThemeColors } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'

const summaryHtml = (content: string, colors: ThemeColors) => `
  <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: -apple-system, system-ui, sans-serif;
          font-size: 13px;
          line-height: 1.5;
          color: ${colors.mutedForeground};
          background-color: transparent;
          overflow: hidden;
        }
        a { color: ${colors.foreground}; }
        p { margin-bottom: 6px; }
        p:last-child { margin-bottom: 0; }
        img { max-width: 100%; border-radius: 6px; }
      </style>
    </head>
    <body>
      ${content}
      <script>
        function postHeight() {
          const height = document.body.scrollHeight;
          window.ReactNativeWebView.postMessage(JSON.stringify({ height }));
        }
        window.addEventListener('load', postHeight);
        new ResizeObserver(postHeight).observe(document.body);
      </script>
    </body>
  </html>
`

function HtmlSummary({ html }: { html: string }) {
    const { colors } = useTheme()
    const [height, setHeight] = useState(40)

    const onMessage = useCallback((e: WebViewMessageEvent) => {
        try {
            const data = JSON.parse(e.nativeEvent.data)
            if (data.height && typeof data.height === 'number') {
                setHeight(Math.min(data.height, 300))
            }
        } catch {}
    }, [])

    return (
        <WebView
            source={{ html: summaryHtml(html, colors) }}
            style={[styles.webview, { height }]}
            scrollEnabled={false}
            showsVerticalScrollIndicator={false}
            originWhitelist={['*']}
            onMessage={onMessage}
            javaScriptEnabled
            transparent
        />
    )
}

export default function ManagePodcastsScreen() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const podcasts = $api.useQuery('get', '/api/v1/podcasts')
    const deletePodcast = $api.useMutation('delete', '/api/v1/podcasts/{id}')

    const confirmDelete = (id: string, name: string) => {
        Alert.alert(t('podcast-delete-title'), t('podcast-delete-message', { name }), [
            { text: t('cancel'), style: 'cancel' },
            {
                text: t('delete'),
                style: 'destructive',
                onPress: () => {
                    deletePodcast
                        .mutateAsync({
                            params: { path: { id } },
                            body: { delete_files: false },
                        })
                        .then(() => {
                            podcasts.refetch()
                        })
                        .catch((error) => {
                            console.error('Failed to delete podcast:', error)
                            Alert.alert(t('error'), t('podcast-delete-failed'))
                        })
                },
            },
        ])
    }

    return (
        <ScrollView
            style={{ flex: 1, backgroundColor: colors.background }}
            contentContainerStyle={styles.contentContainer}
        >
            {podcasts.isLoading ? (
                <LoadingView />
            ) : (podcasts.data?.length ?? 0) === 0 ? (
                <EmptyState icon="mic-outline" title={t('no-podcasts-title')} message={t('no-podcasts-body')} />
            ) : (
                <>
                    <AppText variant="caption">{t('podcasts-count', { count: podcasts.data?.length ?? 0 })}</AppText>

                    {podcasts.data?.map((p) => (
                        <Card key={p.id} style={{ gap: 12 }}>
                            <View style={styles.cardHeader}>
                                <Image
                                    source={{ uri: p.image_url }}
                                    style={[styles.cardImage, { backgroundColor: colors.muted }]}
                                />
                                <View style={{ flex: 1, gap: 2 }}>
                                    <AppText variant="heading" numberOfLines={2}>
                                        {p.name}
                                    </AppText>
                                    {!!p.author && (
                                        <AppText variant="caption" numberOfLines={2}>
                                            {p.author}
                                        </AppText>
                                    )}
                                </View>
                                <IconButton
                                    icon="trash-outline"
                                    variant="ghost"
                                    iconSize={18}
                                    color={colors.destructive}
                                    accessibilityLabel={t('delete')}
                                    onPress={() => confirmDelete(p.id, p.name)}
                                />
                            </View>

                            {!!p.summary && (
                                <>
                                    <Divider />
                                    <HtmlSummary html={p.summary} />
                                </>
                            )}

                            {p.keywords && p.keywords.length > 0 && (
                                <>
                                    <Divider />
                                    <View style={styles.keywordsRow}>
                                        {[
                                            ...new Set(
                                                p.keywords
                                                    .split(',')
                                                    .map((keyword) => keyword.trim())
                                                    .filter(Boolean),
                                            ),
                                        ].map((keyword) => (
                                            <Badge key={keyword} label={keyword} />
                                        ))}
                                    </View>
                                </>
                            )}
                        </Card>
                    ))}
                </>
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    contentContainer: {
        paddingHorizontal: SCREEN_PADDING,
        paddingTop: 12,
        paddingBottom: 100,
        gap: 14,
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
    },
    cardImage: {
        width: 64,
        height: 64,
        borderRadius: radius.md,
    },
    webview: {
        backgroundColor: 'transparent',
        width: '100%',
    },
    keywordsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },
})
