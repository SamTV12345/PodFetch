import { $api } from '@/lib/http'
import type { components } from '../../../schema'
import { useCurrentEpisode } from './queue'

type Chapter = components['schemas']['PodcastChapterDto']

/** The chapters of the episode that is playing (none while nothing plays). */
export const usePlayingChapters = (): Chapter[] => {
    const id = useCurrentEpisode()?.podcastEpisode.id
    return (
        $api.useQuery(
            'get',
            '/api/v1/podcasts/episodes/{id}/chapters',
            { params: { path: { id: id ?? '' } } },
            { enabled: id !== undefined },
        ).data ?? []
    )
}

/** Where each chapter after the first starts, in percent of the episode. */
export const chapterMarks = (chapters: Chapter[], duration: number) =>
    duration > 0
        ? chapters
              .map((chapter) => (chapter.startTime / duration) * 100)
              .filter((percent) => percent > 0 && percent < 100)
        : []

/** The chapter that covers `seconds`. */
export const chapterAt = (chapters: Chapter[], seconds: number) =>
    chapters.findLast((chapter) => chapter.startTime <= seconds)
