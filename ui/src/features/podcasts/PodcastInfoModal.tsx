import { Download, Trash2 } from 'lucide-react'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Heading2 } from '@/components/Heading2'
import { IconButton } from '@/components/IconButton'
import { SafeHtml } from '@/components/SafeHtml'
import { TabButtons } from '@/components/TabButtons'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { PodcastEpisodeChapterTable } from '@/features/player/PodcastEpisodeChapterTable'
import { downloadFile } from '@/lib/download'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'

const inferExtension = (url: string): string => {
    try {
        const cleanPath = url.split('?')[0] || ''
        const parts = cleanPath.split('.')
        const ext = parts[parts.length - 1]?.toLowerCase() || ''
        return /^[a-z0-9]{2,8}$/.test(ext) ? ext : 'mp3'
    } catch {
        return 'mp3'
    }
}

type PodcastInfoModalProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    episode: components['schemas']['PodcastEpisodeDto'] | undefined
}

export const PodcastInfoModal: FC<PodcastInfoModalProps> = ({ open, onOpenChange, episode }) => {
    const { t } = useTranslation()
    const [selectedTab, setSelectedTab] = useState<'description' | 'chapters'>('description')
    const deleteEpisodeDownloadMutation = $api.useMutation('delete', '/api/v1/episodes/{id}/download')

    const deleteEpisodeDownloadOnServer = (episodeId: string) => {
        deleteEpisodeDownloadMutation
            .mutateAsync({
                params: {
                    path: {
                        id: episodeId,
                    },
                },
            })
            .then(() => {
                onOpenChange(false)
            })
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            {/*
              Layout note: shadcn's DialogContent defaults to `grid`; for a
              scrolling tab body we need a flex column with a real height
              budget. `max-h-[85vh]` gives the chapter table somewhere to
              live, and `min-h-0` on the flex-1 child lets it shrink below
              its content (so overflow-y-auto actually engages instead of
              the dialog growing past the viewport).
            */}
            <DialogContent className="w-full max-w-2xl sm:max-w-2xl max-h-[85vh] flex flex-col">
                {/* The right padding keeps the buttons clear of the dialog's close button. */}
                <div className="mb-4 flex shrink-0 items-start gap-2 pr-6">
                    <DialogTitle
                        render={<Heading2 className="min-w-0 flex-1 wrap-anywhere">{episode?.name || ''}</Heading2>}
                    />
                    <DialogDescription className="sr-only">{t('podcast-episode-details')}</DialogDescription>
                    <IconButton
                        label={t('download-computer')}
                        className={
                            episode
                                ? 'cursor-pointer text-muted-foreground hover:text-foreground'
                                : 'text-subtle-foreground'
                        }
                        onClick={() => {
                            if (episode) {
                                const extension = inferExtension(episode.local_url || episode.url)
                                const downloadUrl = episode.status ? episode.local_url : episode.url
                                downloadFile(downloadUrl, `${episode.name}.${extension}`)
                            }
                        }}
                    >
                        <Download size={20} aria-hidden="true" />
                    </IconButton>
                    {episode?.status && (
                        <IconButton
                            label={t('delete')}
                            className="cursor-pointer text-destructive hover:text-destructive/80"
                            onClick={() => deleteEpisodeDownloadOnServer(episode?.episode_id)}
                        >
                            <Trash2 size={20} aria-hidden="true" />
                        </IconButton>
                    )}
                </div>
                <TabButtons
                    className="mb-4 shrink-0"
                    value={selectedTab}
                    onChange={setSelectedTab}
                    tabs={[
                        { value: 'description', label: t('description') },
                        { value: 'chapters', label: t('chapters') },
                    ]}
                />
                {episode && (
                    <div className="flex-1 min-h-0 overflow-y-auto pr-1">
                        {selectedTab === 'description' ? (
                            <SafeHtml
                                as="p"
                                className="leading-[1.75] text-sm text-foreground"
                                html={episode.description}
                            />
                        ) : (
                            <PodcastEpisodeChapterTable podcastEpisode={episode} />
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    )
}
