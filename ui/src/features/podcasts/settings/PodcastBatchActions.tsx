import { type FC, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'

type Confirmation = {
    headerText: string
    bodyText: string
    acceptText: string
    onAccept: () => void
}

/** An action's name and explanation (left) and what starts it (right). */
const ActionRow: FC<{ title: string; explanation: string; children: ReactNode }> = ({
    title,
    explanation,
    children,
}) => (
    <>
        <div className="ui-text">
            <div>{title}</div>
            <div className="text-xs ui-text-muted">{explanation}</div>
        </div>
        {children}
    </>
)

const atLeastOne = (value: string) => Math.max(1, Number(value) || 1)

/** One-off jobs on all of a podcast's episodes; the destructive ones ask first. */
export const PodcastBatchActions: FC<{ podcastId: string }> = ({ podcastId }) => {
    const { t } = useTranslation()
    const [range, setRange] = useState({ from: 1, to: 50 })
    const [confirmation, setConfirmation] = useState<Confirmation | null>(null)

    const downloadAllMissing = $api.useMutation('post', '/api/v1/podcasts/{id}/episodes/download-all')
    const downloadRange = $api.useMutation('post', '/api/v1/podcasts/{id}/episodes/download-range')
    const resyncFiles = $api.useMutation('post', '/api/v1/podcasts/{id}/episodes/resync-files')
    const resyncDb = $api.useMutation('post', '/api/v1/podcasts/{id}/episodes/resync-db')
    const deleteAllDownloads = $api.useMutation('delete', '/api/v1/podcasts/{id}/episodes/downloads')

    const path = { params: { path: { id: podcastId } } }
    const notify = (message: string) => () => enqueueSnackbar(message, { variant: 'success' })
    const notifyAffected = ({ affected }: { affected: number }) =>
        enqueueSnackbar(t('affected-n-episodes', { count: affected }), { variant: 'success' })

    return (
        <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 items-center">
            <ActionRow title={t('download-all-missing')} explanation={t('download-all-missing-explanation')}>
                <CustomButtonSecondary
                    onClick={() => downloadAllMissing.mutate(path, { onSuccess: notify(t('download-all-missing')) })}
                >
                    {t('run')}
                </CustomButtonSecondary>
            </ActionRow>

            <ActionRow title={t('download-range')} explanation={t('download-range-explanation')}>
                <div className="flex items-center gap-2">
                    <CustomInput
                        type="number"
                        min={1}
                        className="w-16"
                        aria-label={t('download-range-from')}
                        value={range.from}
                        onChange={(e) => setRange({ ...range, from: atLeastOne(e.target.value) })}
                    />
                    <span className="ui-text-muted">–</span>
                    <CustomInput
                        type="number"
                        min={1}
                        className="w-16"
                        aria-label={t('download-range-to')}
                        value={range.to}
                        onChange={(e) => setRange({ ...range, to: atLeastOne(e.target.value) })}
                    />
                    <CustomButtonSecondary
                        onClick={() =>
                            downloadRange.mutate({ ...path, body: range }, { onSuccess: notify(t('download-range')) })
                        }
                    >
                        {t('run')}
                    </CustomButtonSecondary>
                </div>
            </ActionRow>

            <ActionRow title={t('redownload-missing-files')} explanation={t('redownload-missing-files-explanation')}>
                <CustomButtonSecondary
                    onClick={() => resyncFiles.mutate(path, { onSuccess: notify(t('redownload-missing-files')) })}
                >
                    {t('run')}
                </CustomButtonSecondary>
            </ActionRow>

            <ActionRow title={t('refresh-local-state')} explanation={t('refresh-local-state-explanation')}>
                <CustomButtonSecondary
                    onClick={() =>
                        setConfirmation({
                            headerText: t('confirm-refresh-local-state-header'),
                            bodyText: t('confirm-refresh-local-state-body'),
                            acceptText: t('run'),
                            onAccept: () => resyncDb.mutate(path, { onSuccess: notifyAffected }),
                        })
                    }
                >
                    {t('run')}
                </CustomButtonSecondary>
            </ActionRow>

            <ActionRow title={t('delete-all-downloads')} explanation={t('delete-all-downloads-explanation')}>
                <CustomButtonSecondary
                    className="border-(--danger-fg-color)! text-(--danger-fg-color)! hover:border-(--danger-fg-color-hover)! hover:text-(--danger-fg-color-hover)! hover:shadow-[0_2px_16px_var(--danger-fg-color-hover)]!"
                    onClick={() =>
                        setConfirmation({
                            headerText: t('confirm-delete-all-downloads-header'),
                            bodyText: t('confirm-delete-all-downloads-body'),
                            acceptText: t('delete'),
                            onAccept: () => deleteAllDownloads.mutate(path, { onSuccess: notifyAffected }),
                        })
                    }
                >
                    {t('delete')}
                </CustomButtonSecondary>
            </ActionRow>

            {confirmation && (
                <ConfirmModal
                    open
                    onOpenChange={(open) => !open && setConfirmation(null)}
                    headerText={confirmation.headerText}
                    bodyText={confirmation.bodyText}
                    acceptText={confirmation.acceptText}
                    rejectText={t('cancel')}
                    onAccept={() => {
                        confirmation.onAccept()
                        setConfirmation(null)
                    }}
                />
            )}
        </div>
    )
}
