import { t } from 'i18next'
import { CirclePlay } from 'lucide-react'
import { type FC, useMemo } from 'react'
import { IconButton } from '@/components/IconButton'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'
import { usePlayback } from './usePlayback'

type PodcastEpisodeChapterTableProps = {
    podcastEpisode: components['schemas']['PodcastEpisodeDto']
    className?: string
}

export const PodcastEpisodeChapterTable: FC<PodcastEpisodeChapterTableProps> = ({ podcastEpisode, className }) => {
    const { playEpisode } = usePlayback()
    const chapters = $api.useQuery('get', '/api/v1/podcasts/episodes/{id}/chapters', {
        params: {
            path: {
                id: podcastEpisode.id,
            },
        },
    })

    const timeslotDisplay = useMemo(() => {
        if (!chapters.data) {
            return []
        }
        return chapters.data.map((chapter) => {
            const start_minutes =
                chapter.startTime / 60 >= 1
                    ? `${Math.floor(chapter.startTime / 60)}:${(chapter.startTime % 60).toString().padStart(2, '0')}`
                    : `0:${chapter.startTime.toString().padStart(2, '0')}`
            const end_minutes =
                chapter.endTime / 60 >= 1
                    ? `${Math.floor(chapter.endTime / 60)}:${(chapter.endTime % 60).toString().padStart(2, '0')}`
                    : `0:${chapter.endTime.toString().padStart(2, '0')}`

            return `${start_minutes} - ${end_minutes}min`
        })
    }, [chapters])

    return (
        <div className={className}>
            <table className="text-left text-sm text-foreground w-full">
                <thead>
                    <tr className="border-b border-border">
                        <th scope="col" className="pr-2 py-3">
                            {t('title')}
                        </th>
                        <th scope="col" className="pr-2 py-3  hidden sm:table-cell">
                            {t('timeslot')}
                        </th>
                        <th scope="col" className="px-2 py-3">
                            {t('actions')}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {chapters.data?.map((chapter, index) => (
                        <tr className="border-b border-border" key={chapter.id}>
                            <td className="pr-2 py-4 break-words">{chapter.title}</td>
                            <td className="pr-2 py-4 hidden sm:table-cell">{timeslotDisplay[index]}</td>
                            <td className="pr-2 py-4">
                                <IconButton
                                    label={t('play-chapter')}
                                    className="cursor-pointer text-foreground hover:text-muted-foreground active:scale-90"
                                    onClick={async (e) => {
                                        e.stopPropagation()
                                        await playEpisode(
                                            { podcastEpisode, podcastHistoryItem: null },
                                            { seconds: chapter.startTime ?? 0 },
                                        )
                                    }}
                                >
                                    <CirclePlay size={32} strokeWidth={1.5} aria-hidden="true" />
                                </IconButton>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
