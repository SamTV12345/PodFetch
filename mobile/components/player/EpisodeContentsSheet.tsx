import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { $api } from '@/client'
import { TimedList } from '@/components/player/TimedList'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { LoadingView, Notice } from '@/components/ui/Feedback'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Sheet } from '@/components/ui/Sheet'
import { useMarkedAds } from '@/hooks/useMarkedAds'
import type { components } from '@/schema'
import { chapterIndexAt, markedAdOf, segmentIndexAt } from '@/utils/episodeContents'

type PartProps = { position: number; onSeek: (seconds: number) => void }

/** Loads the transcript of the episode when it is shown. */
const Transcript = ({ episodeId, position, onSeek }: PartProps & { episodeId: string }) => {
    const { t } = useTranslation()
    const transcript = $api.useQuery('get', '/api/v1/podcasts/episodes/{id}/transcript', {
        params: { path: { id: episodeId } },
    })
    const ads = useMarkedAds(episodeId)
    const segments = transcript.data?.segments ?? []
    const { selection } = ads

    if (transcript.isLoading) return <LoadingView style={{ flex: 0 }} />
    if (transcript.isError) {
        return (
            <Notice
                tone="destructive"
                message={t('contents-load-failed')}
                onPress={() => transcript.refetch()}
                style={{ margin: 18 }}
            />
        )
    }

    const rows = segments.map((segment, index) => {
        const { idx, startMs, endMs, text, speaker } = segment
        const ad = markedAdOf(ads.segments, segment)
        const previous = segments[index - 1]
        const adId = ad?.markedAdId
        const startsAd = ad && (!previous || markedAdOf(ads.segments, previous)?.uuid !== ad.uuid)
        return {
            key: String(idx),
            // Without an end a line can't be the end of an ad.
            seconds: startMs == null || (ads.marking && endMs == null) ? null : startMs / 1000,
            text,
            speaker,
            isAd: ad !== undefined,
            header: startsAd ? (
                <View style={styles.ad}>
                    <AppText variant="captionStrong">{t('marked-ad')}</AppText>
                    {ads.allowed && adId && (
                        <Button
                            variant="ghost"
                            size="sm"
                            block={false}
                            label={t('unmark-ad')}
                            disabled={ads.isUnmarking}
                            onPress={() => ads.unmark(adId)}
                        />
                    )}
                </View>
            ) : undefined,
        }
    })

    return (
        <>
            {ads.marking ? (
                <View style={styles.bar}>
                    <AppText variant="caption">{t('mark-ad-hint')}</AppText>
                    <View style={styles.buttons}>
                        <Button
                            variant="secondary"
                            size="sm"
                            style={{ flex: 1 }}
                            label={t('cancel')}
                            onPress={ads.cancel}
                        />
                        <Button
                            size="sm"
                            style={{ flex: 1 }}
                            label={t('mark-ad-save')}
                            disabled={selection === null}
                            loading={ads.isSaving}
                            onPress={() => ads.save(segments)}
                        />
                    </View>
                </View>
            ) : (
                ads.allowed &&
                segments.some(({ startMs, endMs }) => startMs != null && endMs != null) && (
                    <View style={styles.bar}>
                        <Button variant="secondary" size="sm" label={t('mark-ad')} onPress={ads.start} />
                    </View>
                )
            )}
            <TimedList
                rows={rows}
                active={segmentIndexAt(segments, position)}
                onSeek={onSeek}
                picking={
                    ads.marking
                        ? {
                              picked: (key) =>
                                  selection !== null && Number(key) >= selection.from && Number(key) <= selection.to,
                              onPick: (key) => ads.pick(Number(key)),
                          }
                        : undefined
                }
            />
        </>
    )
}

type EpisodeContentsSheetProps = PartProps & {
    visible: boolean
    onClose: () => void
    episodeId: string
    chapters: components['schemas']['PodcastChapterDto'][]
    hasTranscript: boolean
}

/** The chapters and the transcript of the playing episode; tapping a row plays from there. */
export const EpisodeContentsSheet = ({
    visible,
    onClose,
    episodeId,
    chapters,
    hasTranscript,
    position,
    onSeek,
}: EpisodeContentsSheetProps) => {
    const { t } = useTranslation()
    const [chosen, setChosen] = useState<'chapters' | 'transcript'>('chapters')
    const both = chapters.length > 0 && hasTranscript
    const part = both ? chosen : hasTranscript ? 'transcript' : 'chapters'

    return (
        <Sheet visible={visible} onClose={onClose} title={t(both ? 'chapters-and-transcript' : part)} maxHeight="90%">
            {both && (
                <View style={{ paddingHorizontal: 18, paddingTop: 14 }}>
                    <SegmentedControl
                        segments={[
                            { value: 'chapters', label: t('chapters') },
                            { value: 'transcript', label: t('transcript') },
                        ]}
                        value={part}
                        onChange={setChosen}
                    />
                </View>
            )}
            {part === 'transcript' ? (
                <Transcript episodeId={episodeId} position={position} onSeek={onSeek} />
            ) : (
                <TimedList
                    rows={chapters.map(({ id, startTime, title }) => ({ key: id, seconds: startTime, text: title }))}
                    active={chapterIndexAt(chapters, position)}
                    onSeek={onSeek}
                />
            )}
        </Sheet>
    )
}

const styles = StyleSheet.create({
    bar: { gap: 10, paddingHorizontal: 18, paddingTop: 14 },
    buttons: { flexDirection: 'row', gap: 10 },
    ad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 8, paddingTop: 6 },
})
