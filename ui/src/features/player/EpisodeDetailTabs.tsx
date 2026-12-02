import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SafeHtml } from '@/components/SafeHtml'
import { cn } from '@/lib/utils'
import type { components } from '../../../schema'
import { isVideoUrl } from './media'
import { MediaSlot } from './PlayerProvider'
import { PodcastEpisodeChapterTable } from './PodcastEpisodeChapterTable'
import { PodcastEpisodeTranscript } from './PodcastEpisodeTranscript'

type Tab = 'video' | 'description' | 'chapters' | 'transcript'

type EpisodeDetailTabsProps = {
    /** Key this component on the episode: each episode starts on its default tab. */
    episode: components['schemas']['PodcastEpisodeDto']
}

/** Video (for video episodes), description, chapters and transcript of the playing episode. */
export const EpisodeDetailTabs = ({ episode }: EpisodeDetailTabsProps) => {
    const { t } = useTranslation()
    const isVideo = isVideoUrl(episode.local_url || episode.url)
    const [tab, setTab] = useState<Tab>(isVideo ? 'video' : 'description')
    const tabs: Tab[] = isVideo
        ? ['video', 'description', 'chapters', 'transcript']
        : ['description', 'chapters', 'transcript']

    return (
        <div>
            <div role="tablist" className="flex flex-wrap gap-2 border-b border-border mb-6 text-muted-foreground">
                {tabs.map((name) => (
                    <button
                        key={name}
                        type="button"
                        role="tab"
                        aria-selected={tab === name}
                        onClick={() => setTab(name)}
                        className={cn(
                            'cursor-pointer inline-block px-2 py-4',
                            tab === name && 'border-b-2 border-foreground text-foreground',
                        )}
                    >
                        {t(name)}
                    </button>
                ))}
            </div>

            <div className="overflow-y-auto overflow-x-hidden max-h-11/12 pr-2">
                {tab === 'video' && (
                    <div className="space-y-4 mb-4">
                        <div className="w-full max-w-[960px] aspect-video rounded-xl bg-black/40 border border-border overflow-hidden">
                            <MediaSlot className="w-full h-full rounded-xl bg-black object-contain" />
                        </div>
                        <p className="text-sm text-muted-foreground">{t('media-controls-hint')}</p>
                    </div>
                )}
                {tab === 'description' && (
                    <SafeHtml
                        className="text-sm md:text-base leading-7 text-foreground max-w-full break-words [overflow-wrap:anywhere] [word-break:break-word] [&_a]:text-foreground [&_a:hover]:text-foreground [&_p]:mb-4 [&_ul]:list-disc [&_ul]:ml-6 [&_ol]:list-decimal [&_ol]:ml-6 [&_li]:mb-1"
                        html={episode.description}
                    />
                )}
                {tab === 'chapters' && <PodcastEpisodeChapterTable podcastEpisode={episode} />}
                {tab === 'transcript' && <PodcastEpisodeTranscript podcastEpisode={episode} />}
            </div>
        </div>
    )
}
