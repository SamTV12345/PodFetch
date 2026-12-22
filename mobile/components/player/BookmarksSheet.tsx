import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Button, IconButton } from '@/components/ui/Button'
import { ListCard } from '@/components/ui/Card'
import { EmptyState, LoadingView, Notice } from '@/components/ui/Feedback'
import { Sheet } from '@/components/ui/Sheet'
import { TextField } from '@/components/ui/TextField'
import { useTheme } from '@/hooks/useTheme'
import { formatTime } from '@/utils/progress'

const BOOKMARKS = '/api/v1/podcasts/episodes/{id}/bookmarks'
const MAX_NOTE_LENGTH = 500

type BookmarksProps = {
    episodeId: string
    /** Where the episode is, in seconds: the next bookmark goes there. */
    position: number
    onSeek: (seconds: number) => void
}

const Bookmarks = ({ episodeId, position, onSeek }: BookmarksProps) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const queryClient = useQueryClient()
    const [note, setNote] = useState('')
    const seconds = Math.floor(position)

    const params = { params: { path: { id: episodeId } } }
    const bookmarks = $api.useQuery('get', BOOKMARKS, params)
    const reload = () => queryClient.invalidateQueries({ queryKey: ['get', BOOKMARKS] })
    const add = $api.useMutation('post', BOOKMARKS, {
        onSuccess: () => {
            setNote('')
            return reload()
        },
        onError: () => Alert.alert(t('bookmark-save-failed')),
    })
    const remove = $api.useMutation('delete', '/api/v1/bookmarks/{id}', {
        onSuccess: reload,
        onError: () => Alert.alert(t('bookmark-delete-failed')),
    })

    return (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={{ gap: 10 }}>
                <TextField
                    placeholder={t('bookmark-note')}
                    value={note}
                    onChangeText={setNote}
                    maxLength={MAX_NOTE_LENGTH}
                />
                <Button
                    icon="bookmark-outline"
                    label={t('bookmark-add', { time: formatTime(seconds) })}
                    loading={add.isPending}
                    onPress={() => add.mutate({ ...params, body: { position: seconds, note } })}
                />
            </View>

            {bookmarks.isLoading ? (
                <LoadingView style={{ flex: 0 }} />
            ) : bookmarks.isError ? (
                <Notice tone="destructive" message={t('bookmarks-load-failed')} onPress={() => bookmarks.refetch()} />
            ) : !bookmarks.data?.length ? (
                <EmptyState icon="bookmark-outline" title={t('bookmarks-empty')} />
            ) : (
                <ListCard>
                    {bookmarks.data.map((bookmark) => {
                        const time = formatTime(bookmark.position)
                        return (
                            <View key={bookmark.id} style={styles.row}>
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={[t('bookmark-play', { time }), bookmark.note]
                                        .filter(Boolean)
                                        .join(': ')}
                                    onPress={() => onSeek(bookmark.position)}
                                    style={({ pressed }) => [styles.bookmark, pressed && { opacity: 0.6 }]}
                                >
                                    <AppText variant="captionStrong" tone="primary" style={styles.time}>
                                        {time}
                                    </AppText>
                                    <AppText style={{ flex: 1 }}>{bookmark.note}</AppText>
                                </Pressable>
                                <IconButton
                                    icon="trash-outline"
                                    variant="ghost"
                                    size={36}
                                    iconSize={18}
                                    color={colors.mutedForeground}
                                    accessibilityLabel={t('bookmark-delete', { time })}
                                    disabled={remove.isPending}
                                    onPress={() => remove.mutate({ params: { path: { id: bookmark.id } } })}
                                />
                            </View>
                        )
                    })}
                </ListCard>
            )}
        </ScrollView>
    )
}

/** The user's bookmarks in the playing episode. Loaded when it opens. */
export const BookmarksSheet = ({
    visible,
    onClose,
    ...bookmarks
}: BookmarksProps & { visible: boolean; onClose: () => void }) => {
    const { t } = useTranslation()
    return (
        <Sheet visible={visible} onClose={onClose} title={t('bookmarks')}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flexShrink: 1 }}>
                {visible && <Bookmarks {...bookmarks} />}
            </KeyboardAvoidingView>
        </Sheet>
    )
}

const styles = StyleSheet.create({
    content: { padding: 18, gap: 18 },
    row: { flexDirection: 'row', alignItems: 'center', paddingRight: 6 },
    bookmark: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
    time: { minWidth: 48, fontVariant: ['tabular-nums'] },
})
