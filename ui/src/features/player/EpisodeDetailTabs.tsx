import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SafeHtml } from '@/components/SafeHtml'
import { TabButtons } from '@/components/TabButtons'
import type { components } from '../../../schema'
import { EpisodeBookmarks } from './EpisodeBookmarks'
import { PodcastEpisodeChapterTable } from './PodcastEpisodeChapterTable'
import { PodcastEpisodeTranscript } from './PodcastEpisodeTranscript'

type Tab = 'description' | 'chapters' | 'transcript' | 'bookmarks'

type EpisodeDetailTabsProps = {
    /** Key this component on the episode: each episode starts on its default tab. */
    episode: components['schemas']['PodcastEpisodeDto']
}

/** Description, chapters, transcript and bookmarks of the playing episode (a video shows beside them, see VideoView). */
export const EpisodeDetailTabs = ({ episode }: EpisodeDetailTabsProps) => {
    const { t } = useTranslation()
    const [tab, setTab] = useState<Tab>('description')
    const tabs: Tab[] = ['description', 'chapters', 'transcript', 'bookmarks']

    return (
        <div>
            <TabButtons
                variant="pill"
                className="mb-5"
                value={tab}
                onChange={setTab}
                tabs={tabs.map((name) => ({ value: name, label: t(name) }))}
            />

            <div className="pr-2">
                {tab === 'description' && (
                    <SafeHtml
                        className="text-[0.9375rem] leading-7 text-foreground max-w-prose break-words [overflow-wrap:anywhere] [word-break:break-word] [&_a]:text-foreground [&_a:hover]:text-foreground [&_p]:mb-4 [&_ul]:list-disc [&_ul]:ml-6 [&_ol]:list-decimal [&_ol]:ml-6 [&_li]:mb-1"
                        html={episode.description}
                    />
                )}
                {tab === 'chapters' && <PodcastEpisodeChapterTable podcastEpisode={episode} />}
                {tab === 'transcript' && <PodcastEpisodeTranscript podcastEpisode={episode} />}
                {tab === 'bookmarks' && <EpisodeBookmarks podcastEpisode={episode} />}
            </div>
        </div>
    )
}
