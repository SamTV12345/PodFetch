import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { $api } from '@/client'
import { TimedList } from '@/components/player/TimedList'
import { LoadingView, Notice } from '@/components/ui/Feedback'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Sheet } from '@/components/ui/Sheet'
import type { components } from '@/schema'
import { chapterIndexAt, segmentIndexAt } from '@/utils/episodeContents'

type PartProps = { position: number; onSeek: (seconds: number) => void }

/** Loads the transcript of the episode when it is shown. */
const Transcript = ({ episodeId, position, onSeek }: PartProps & { episodeId: string }) => {
    const { t } = useTranslation()
    const transcript = $api.useQuery('get', '/api/v1/podcasts/episodes/{id}/transcript', {
        params: { path: { id: episodeId } },
    })
    const segments = transcript.data?.segments ?? []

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
    return (
        <TimedList
            rows={segments.map(({ idx, startMs, text, speaker }) => ({
                key: String(idx),
                seconds: startMs == null ? null : startMs / 1000,
                text,
                speaker,
            }))}
            active={segmentIndexAt(segments, position)}
            onSeek={onSeek}
        />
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
