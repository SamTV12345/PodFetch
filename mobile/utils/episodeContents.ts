import type { components } from '@/schema'

type Chapter = components['schemas']['PodcastChapterDto']
type Segment = components['schemas']['TranscriptSegmentDto']

/** The index of the chapter that covers `seconds`, -1 before the first. */
export const chapterIndexAt = (chapters: Chapter[], seconds: number) =>
    chapters.findLastIndex((chapter) => chapter.startTime <= seconds)

/** The index of the segment spoken at `seconds`: the last one that started, -1 before the first. */
export const segmentIndexAt = (segments: Segment[], seconds: number) =>
    segments.findLastIndex((segment) => segment.startMs != null && segment.startMs <= seconds * 1000)
