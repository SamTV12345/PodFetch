import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView } from 'react-native'
import { $api } from '@/client'
import { ListCard, ListRow } from '@/components/ui/Card'
import { EmptyState, LoadingView, Notice } from '@/components/ui/Feedback'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { SCREEN_PADDING } from '@/constants/theme'
import { useAudioPlayerPadding } from '@/hooks/useAudioPlayerPadding'

export default function PlaylistsScreen() {
    const { t } = useTranslation()
    const { isPlayerActive } = useAudioPlayerPadding()
    const playlists = $api.useQuery('get', '/api/v1/playlist')

    return (
        <Screen>
            <ScreenHeader title={t('playlists')} />
            {playlists.isLoading ? (
                <LoadingView />
            ) : (
                <ScrollView
                    contentContainerStyle={{
                        paddingHorizontal: SCREEN_PADDING,
                        paddingTop: 8,
                        paddingBottom: isPlayerActive ? 110 : 32,
                    }}
                >
                    {playlists.isError ? (
                        <Notice tone="destructive" message={t('load-failed')} onPress={() => playlists.refetch()} />
                    ) : playlists.data?.length ? (
                        <ListCard>
                            {playlists.data.map((playlist) => (
                                <ListRow
                                    key={playlist.id}
                                    icon="list-outline"
                                    title={playlist.name}
                                    subtitle={t('episode-count', { count: playlist.items.length })}
                                    onPress={() =>
                                        router.push({ pathname: '/playlists/[id]', params: { id: playlist.id } })
                                    }
                                />
                            ))}
                        </ListCard>
                    ) : (
                        <EmptyState
                            icon="list-outline"
                            title={t('no-playlists-yet')}
                            message={t('playlists-create-hint')}
                        />
                    )}
                </ScrollView>
            )}
        </Screen>
    )
}
