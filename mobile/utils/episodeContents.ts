import type { components } from '@/schema'

type Chapter = components['schemas']['PodcastChapterDto']
type Segment = components['schemas']['TranscriptSegmentDto']

/** The index of the chapter that covers `seconds`, -1 before the first. */
export const chapterIndexAt = (chapters: Chapter[], seconds: number) =>
    chapters.findLastIndex((chapter) => chapter.startTime <= seconds)

/** The index of the segment spoken at `seconds`: the last one that started, -1 before the first. */
export const segmentIndexAt = (segments: Segment[], seconds: number) =>
    segments.findLastIndex((segment) => segment.startMs != null && segment.startMs <= seconds * 1000)

/** The first and the last line of the ad being marked, by index. */
export type Selection = { from: number; to: number }

/** The first tap picks a line, the second one the other end; the next starts over. */
export const extendSelection = (selection: Selection | null, idx: number): Selection =>
    selection === null || selection.from !== selection.to
        ? { from: idx, to: idx }
        : { from: Math.min(selection.from, idx), to: Math.max(selection.to, idx) }

/** The marked ad a line of the transcript belongs to (same rule as the web player). */
export const markedAdOf = (skips: components['schemas']['SponsorSegmentDto'][], { startMs, endMs }: Segment) => {
    if (startMs == null || endMs == null) return undefined
    const middle = (startMs + endMs) / 2
    return skips.find((skip) => skip.markedAdId && skip.startMs <= middle && middle <= skip.endMs)
}
