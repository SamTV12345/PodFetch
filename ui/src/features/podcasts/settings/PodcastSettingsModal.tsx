import { Settings } from 'lucide-react'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { Loading } from '@/components/Loading'
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import type { components } from '../../../../schema'
import { PodcastBatchActions } from './PodcastBatchActions'
import { PodcastSettingsForm } from './PodcastSettingsForm'
import { usePodcastSettings } from './usePodcastSettings'

type Tab = 'settings' | 'actions'

const TabButton: FC<{ selected: boolean; onSelect: () => void; children: string }> = ({
    selected,
    onSelect,
    children,
}) => (
    <button
        type="button"
        role="tab"
        aria-selected={selected}
        onClick={onSelect}
        className={`px-4 py-2 -mb-px border-b-2 transition-colors cursor-pointer ${
            selected
                ? 'border-foreground text-foreground'
                : 'border-transparent text-foreground hover:text-foreground/70'
        }`}
    >
        {children}
    </button>
)

/** Rendered only while the dialog is open, so closing it drops unsaved edits. */
const PodcastSettingsPanel: FC<{ podcastId: string }> = ({ podcastId }) => {
    const { t } = useTranslation()
    const [tab, setTab] = useState<Tab>('settings')
    const { settings, save, isSaving } = usePodcastSettings(podcastId)

    const cancel = <DialogClose render={<CustomButtonSecondary>{t('cancel')}</CustomButtonSecondary>} />

    return (
        <>
            <div className="flex gap-2 mb-5 border-b border-border" role="tablist">
                <TabButton selected={tab === 'settings'} onSelect={() => setTab('settings')}>
                    {t('settings')}
                </TabButton>
                <TabButton selected={tab === 'actions'} onSelect={() => setTab('actions')}>
                    {t('batch-actions')}
                </TabButton>
            </div>

            {tab === 'settings' &&
                (settings ? (
                    <PodcastSettingsForm settings={settings} onSave={save} isSaving={isSaving} cancel={cancel} />
                ) : (
                    <Loading />
                ))}

            {tab === 'actions' && (
                <>
                    <PodcastBatchActions podcastId={podcastId} />
                    <div className="mt-6 flex justify-end gap-3">{cancel}</div>
                </>
            )}
        </>
    )
}

/** The podcast's settings and batch actions, behind the gear button on its page. */
export const PodcastSettingsModal: FC<{ podcast: components['schemas']['PodcastDto'] }> = ({ podcast }) => {
    const { t } = useTranslation()

    return (
        <Dialog>
            <DialogTrigger
                render={
                    <button
                        type="button"
                        aria-label={t('podcast-settings')}
                        title={t('podcast-settings')}
                        className="grid h-10 w-10 place-items-center rounded-lg border border-input bg-card text-foreground transition-colors hover:bg-accent"
                    >
                        <Settings size={16} aria-hidden="true" />
                    </button>
                }
            />

            <DialogContent className="max-w-3xl sm:max-w-3xl">
                <DialogTitle className="text-foreground text-2xl">{t('settings')}</DialogTitle>
                <DialogDescription className="text-foreground">{t('settings-configure')}</DialogDescription>
                <hr className="mb-5 mt-1 border-border" />
                <PodcastSettingsPanel podcastId={podcast.id} />
            </DialogContent>
        </Dialog>
    )
}
