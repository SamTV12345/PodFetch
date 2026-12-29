import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, Share, View } from 'react-native'
import WebView from 'react-native-webview'
import { DownloadButton } from '@/components/DownloadButton'
import { AppText } from '@/components/ui/AppText'
import { ListCard, ListRow } from '@/components/ui/Card'
import { Cover } from '@/components/ui/Cover'
import { Sheet } from '@/components/ui/Sheet'
import { radius, type ThemeColors } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { publishedDay } from '@/utils/episode'
import { log } from '@/utils/log'
import { formatTime } from '@/utils/progress'

type Episode = components['schemas']['PodcastEpisodeDto']
type Podcast = components['schemas']['PodcastDto']

/** The show notes as HTML in the theme's colors and fonts. */
const descriptionHtml = (body: string, colors: ThemeColors) => `
<html lang="en">
    <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
            body {
                color: ${colors.mutedForeground};
                font-size: 14px;
                line-height: 22px;
                background-color: ${colors.popover};
                margin: 0;
                padding: 0;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            a { color: ${colors.foreground}; text-decoration: underline; }
            img { max-width: 100%; height: auto; border-radius: 8px; }
        </style>
    </head>
    <body>${body}</body>
</html>`

type Props = { visible: boolean; onClose: () => void; episode: Episode; podcast?: Podcast }

/** Download, share, go to the podcast, episode info and show notes. */
export const PlayerOptionsSheet = ({ visible, onClose, episode, podcast }: Props) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const podcastName = podcast?.name || ''
    const published = publishedDay(episode.date_of_recording)

    const share = async () => {
        try {
            await Share.share({ message: t('share-podcast', { podcast: episode.name, url: episode.url }) })
        } catch (error) {
            log.error('Error sharing:', error)
        }
        onClose()
    }

    const goToPodcast = () => {
        onClose()
        router.back()
        router.push({ pathname: '/podcasts/[id]/details', params: { id: episode.podcast_id } })
    }

    return (
        <Sheet
            visible={visible}
            onClose={onClose}
            maxHeight="90%"
            header={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Cover
                        sources={[episode.local_image_url]}
                        style={{ width: 44, height: 44, borderRadius: radius.md }}
                    />
                    <View style={{ flex: 1 }}>
                        <AppText variant="bodyStrong" numberOfLines={1}>
                            {episode.name}
                        </AppText>
                        <AppText variant="caption" numberOfLines={1}>
                            {podcastName}
                        </AppText>
                    </View>
                </View>
            }
        >
            <ScrollView contentContainerStyle={{ padding: 18, gap: 18 }}>
                <ListCard>
                    {podcast?.id !== undefined && (
                        <ListRow
                            icon="arrow-down-circle-outline"
                            title={t('download')}
                            trailing={<DownloadButton episode={episode} podcast={podcast} size={22} showProgress />}
                        />
                    )}
                    <ListRow icon="share-outline" title={t('share')} onPress={share} chevron={false} />
                    <ListRow icon="albums-outline" title={t('go-to-podcast')} onPress={goToPodcast} />
                    <ListRow
                        icon="information-circle-outline"
                        title={t('episode-info')}
                        subtitle={[
                            `${t('duration')}: ${formatTime(episode.total_time)}`,
                            published && `${t('published')}: ${published}`,
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    />
                </ListCard>

                <View style={{ gap: 10 }}>
                    <AppText variant="heading">{t('description')}</AppText>
                    <View style={{ height: 240 }}>
                        <WebView
                            originWhitelist={['*']}
                            style={{ backgroundColor: 'transparent' }}
                            source={{ html: descriptionHtml(episode.description || t('no-description'), colors) }}
                            scrollEnabled
                            nestedScrollEnabled
                        />
                    </View>
                </View>
            </ScrollView>
        </Sheet>
    )
}
