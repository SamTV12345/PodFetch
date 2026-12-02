import { ArrowLeft, ArrowRight } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { components } from '../../../schema'
import { PlaylistData } from './PlaylistData'
import { PlaylistSearchEpisode } from './PlaylistSearchEpisode'
import { PlaylistSubmitViewer } from './PlaylistSubmitViewer'
import { type PlaylistDraft, useSavePlaylist } from './usePlaylistMutations'

const STEPS = ['name', 'episodes', 'review'] as const
type Step = (typeof STEPS)[number]

type PlaylistWizardProps = {
    /** The playlist to edit; without one the wizard creates a new playlist. */
    playlist: components['schemas']['PlaylistDto'] | undefined
    onDone: () => void
}

/**
 * Name → episodes → review. Mounted only while its dialog is open, so every
 * opening starts from the playlist as it is, without a reset effect.
 */
export const PlaylistWizard = ({ playlist, onDone }: PlaylistWizardProps) => {
    const { t } = useTranslation()
    const [stepIndex, setStepIndex] = useState(0)
    const [draft, setDraft] = useState<PlaylistDraft>({
        name: playlist?.name ?? '',
        items: playlist?.items ?? [],
    })
    const savePlaylist = useSavePlaylist(playlist?.id)

    const step: Step = STEPS[stepIndex] ?? 'name'
    const isLastStep = stepIndex === STEPS.length - 1
    const hasName = draft.name.trim().length > 0
    const hasItems = draft.items.length > 0
    const canContinue = step === 'name' ? hasName : step === 'episodes' ? hasItems : hasName && hasItems

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!canContinue) {
            return
        }
        if (!isLastStep) {
            setStepIndex(stepIndex + 1)
            return
        }
        savePlaylist.mutate(draft, { onSuccess: onDone })
    }

    return (
        <form onSubmit={submit} className="flex flex-col">
            <DialogHeader>
                <DialogTitle>{playlist ? t('update-playlist') : t('add-playlist')}</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                    {stepIndex + 1} / {STEPS.length}
                </DialogDescription>
            </DialogHeader>

            <div className="overflow-y-auto pr-1 max-h-[62vh] md:max-h-[58vh] mt-4">
                {step === 'name' && (
                    <PlaylistData name={draft.name} onNameChange={(name) => setDraft({ ...draft, name })} />
                )}
                {step === 'episodes' && (
                    <PlaylistSearchEpisode items={draft.items} setItems={(items) => setDraft({ ...draft, items })} />
                )}
                {step === 'review' && (
                    <PlaylistSubmitViewer playlistName={draft.name.trim()} episodeCount={draft.items.length} />
                )}
            </div>

            <div className="mt-4 pt-3 flex items-center justify-between border-t border-border">
                {stepIndex === 0 ? (
                    <CustomButtonSecondary type="button" onClick={onDone}>
                        {t('cancel')}
                    </CustomButtonSecondary>
                ) : (
                    <CustomButtonSecondary type="button" onClick={() => setStepIndex(stepIndex - 1)}>
                        <span className="inline-flex items-center gap-1">
                            <ArrowLeft size={16} aria-hidden="true" />
                            <span>{t('back')}</span>
                        </span>
                    </CustomButtonSecondary>
                )}
                {/* One submit button for every step: Enter and click both advance, and only the last step saves. */}
                <CustomButtonPrimary type="submit" loading={savePlaylist.isPending} disabled={!canContinue}>
                    {isLastStep ? (
                        playlist ? (
                            t('update-playlist')
                        ) : (
                            t('create-playlist')
                        )
                    ) : (
                        <span className="inline-flex items-center gap-1">
                            <span>{t('next')}</span>
                            <ArrowRight size={16} aria-hidden="true" />
                        </span>
                    )}
                </CustomButtonPrimary>
            </div>
        </form>
    )
}
