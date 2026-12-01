import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import { type FC, useEffect, useState } from 'react'
import { Switcher } from './Switcher'
import { CustomButtonSecondary } from './CustomButtonSecondary'
import { useTranslation } from 'react-i18next'
import { SettingsInfoIcon } from './SettingsInfoIcon'
import { CustomInput } from './CustomInput'
import { CustomSelect } from './CustomSelect'
import { options } from './SettingsNaming'
import type { components } from '../../schema'
import { $api } from '../utils/http'
import { generatePodcastDefaultSettings } from '../models/PodcastDefaultSettings'
import { getConfigFromHtmlFile } from '../utils/config'

const transcriptionEnabled = getConfigFromHtmlFile()?.transcriptionEnabled ?? false
import {CustomButtonPrimary} from "./CustomButtonPrimary";
import { ConfirmModal } from './ConfirmModal'
import { enqueueSnackbar } from '@/utils/toast'
import { Settings } from 'lucide-react'

type PodcastSetting = components["schemas"]["PodcastSetting"]

type PodcastSettingsModalProps = {
    podcast: components['schemas']['PodcastDto']
}

export const PodcastSettingsModal: FC<PodcastSettingsModalProps> = ({
                                                                        podcast
                                                                    }) => {
    const { t } = useTranslation()

    const settingsQuery = $api.useQuery(
        'get',
        '/api/v1/podcasts/{id}/settings',
        {
            params: { path: { id: podcast.id } },
            retry: false
        }
    )

    // The instance-wide settings act as the fallback the backend applies when a
    // podcast has no activated override, so seed the draft from them rather than
    // from hardcoded constants (see issue #2141).
    const globalSettingsQuery = $api.useQuery('get', '/api/v1/settings')

    const updateSettings = $api.useMutation(
        'put',
        '/api/v1/podcasts/{id}/settings'
    )
    const runCleanupMutation = $api.useMutation('put', '/api/v1/settings/runcleanup')

    const downloadAllMissingMutation = $api.useMutation(
        'post',
        '/api/v1/podcasts/{id}/episodes/download-all'
    )
    const resyncFilesMutation = $api.useMutation(
        'post',
        '/api/v1/podcasts/{id}/episodes/resync-files'
    )
    const resyncDbMutation = $api.useMutation(
        'post',
        '/api/v1/podcasts/{id}/episodes/resync-db'
    )
    const deleteAllDownloadsMutation = $api.useMutation(
        'delete',
        '/api/v1/podcasts/{id}/episodes/downloads'
    )
    const downloadRangeMutation = $api.useMutation(
        'post',
        '/api/v1/podcasts/{id}/episodes/download-range'
    )

    type ConfirmState = {
        headerText: string
        bodyText: string
        acceptText: string
        rejectText: string
        onAccept: () => void
    }
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [confirmData, setConfirmData] = useState<ConfirmState | null>(null)
    const [activeTab, setActiveTab] = useState<'settings' | 'actions'>('settings')
    const [rangeFrom, setRangeFrom] = useState(1)
    const [rangeTo, setRangeTo] = useState(50)

    const [draft, setDraft] = useState<PodcastSetting | null>(null)

    useEffect(() => {
        if (settingsQuery.data) {
            // Fields with server-side serde defaults are optional in the
            // generated schema; normalize them so the local draft stays fully
            // populated.
            setDraft({
                ...settingsQuery.data,
                nfoFormat: settingsQuery.data.nfoFormat ?? 'off',
                coverFilename: settingsQuery.data.coverFilename ?? 'image',
                autoTranscribe: settingsQuery.data.autoTranscribe ?? false,
            })
        } else if (!settingsQuery.isLoading && !globalSettingsQuery.isLoading) {
            setDraft(generatePodcastDefaultSettings(podcast.id, globalSettingsQuery.data))
        }
    }, [settingsQuery.data, settingsQuery.isLoading, globalSettingsQuery.data, globalSettingsQuery.isLoading, podcast.id])

    const update = <K extends keyof PodcastSetting>(
        key: K,
        value: PodcastSetting[K]
    ) => {
        if (!draft) return
        setDraft({ ...draft, [key]: value })
    }

    const save = () => {
        if (!draft) return

        updateSettings.mutate({
            body: draft,
            params: { path: { id: podcast.id } }
        })
    }

    if (!draft) {
        return null
    }

    return (
        <Dialog>
            <DialogTrigger
                render={
                    <button type="button" aria-label={t('podcast-settings')} title={t('podcast-settings')} className="inline cursor-pointer align-middle ui-icon hover:ui-icon-hover">
                        <Settings size={20} aria-hidden="true" />
                    </button>
                }
            />

            <DialogContent className="max-w-2xl sm:max-w-2xl">
                <DialogTitle className="ui-text-accent text-2xl">
                    {t('settings')}
                </DialogTitle>

                <DialogDescription className="ui-text">
                    {t('settings-configure')}
                </DialogDescription>

                <hr className="mb-5 mt-1 ui-border" />

                        <div className="flex gap-2 mb-5 border-b ui-border" role="tablist">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'settings'}
                                onClick={() => setActiveTab('settings')}
                                className={`px-4 py-2 -mb-px border-b-2 transition-colors cursor-pointer ${
                                    activeTab === 'settings'
                                        ? 'border-(--accent-color) text-(--accent-color)'
                                        : 'border-transparent ui-text hover:text-(--accent-color-hover)'
                                }`}
                            >
                                {t('settings')}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'actions'}
                                onClick={() => setActiveTab('actions')}
                                className={`px-4 py-2 -mb-px border-b-2 transition-colors cursor-pointer ${
                                    activeTab === 'actions'
                                        ? 'border-(--accent-color) text-(--accent-color)'
                                        : 'border-transparent ui-text hover:text-(--accent-color-hover)'
                                }`}
                            >
                                {t('batch-actions')}
                            </button>
                        </div>

                        {activeTab === 'settings' && (
                        <div className="grid grid-cols-3 gap-5">
                            <label className="col-span-2 ui-text" htmlFor="podcast-episode-numbering">
                                {t('episode-numbering')}
                            </label>
                            <Switcher id="podcast-episode-numbering"
                                checked={draft.episodeNumbering}
                                onChange={(v) =>
                                    update('episodeNumbering', v)
                                }
                            />

                            <span className="ui-text">
                                {t('auto-cleanup')}
                            </span>
                            <CustomButtonSecondary
                                onClick={() => runCleanupMutation.mutate({})}
                            >
                                {t('run-cleanup')}
                            </CustomButtonSecondary>
                            <Switcher
                                checked={draft.autoCleanup}
                                onChange={(v) =>
                                    update('autoCleanup', v)
                                }
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-days-to-keep">
                                {t('days-to-keep')}
                                <SettingsInfoIcon
                                    headerKey="days-to-keep"
                                    textKey="days-to-keep-explanation"
                                />
                            </label>
                            <CustomInput id="podcast-days-to-keep"
                                type="number"
                                value={draft.autoCleanupDays}
                                onChange={(e) =>
                                    update(
                                        'autoCleanupDays',
                                        Number(e.target.value)
                                    )
                                }
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-auto-update">
                                {t('auto-update')}
                            </label>
                            <Switcher id="podcast-auto-update"
                                checked={draft.autoUpdate}
                                onChange={(v) =>
                                    update('autoUpdate', v)
                                }
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-auto-download">
                                {t('auto-download')}
                            </label>
                            <Switcher id="podcast-auto-download"
                                checked={draft.autoDownload}
                                onChange={(v) =>
                                    update('autoDownload', v)
                                }
                            />

                            {transcriptionEnabled && <>
                                <label className="col-span-2 ui-text" htmlFor="podcast-auto-transcribe">
                                    {t('auto-transcribe')}
                                </label>
                                <Switcher id="podcast-auto-transcribe"
                                    checked={draft.autoTranscribe}
                                    onChange={(v) =>
                                        update('autoTranscribe', v)
                                    }
                                />
                            </>}

                            <label className="col-span-2 ui-text" htmlFor="podcast-colon-replacement">
                                {t('colon-replacement')}
                                <SettingsInfoIcon
                                    headerKey="colon-replacement"
                                    textKey="colon-replacement-explanation"
                                />
                            </label>
                            <CustomSelect id="podcast-colon-replacement"
                                options={options}
                                value={draft.replacementStrategy}
                                onChange={(v) =>
                                    update('replacementStrategy', v)
                                }
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-use-one-cover-for-all-episodes">
                                {t('use-one-cover-for-all-episodes')}
                                <SettingsInfoIcon
                                    headerKey="use-one-cover-for-all-episodes"
                                    textKey="use-one-cover-for-all-episodes-explanation"
                                />
                            </label>
                            <Switcher id="podcast-use-one-cover-for-all-episodes"
                                checked={draft.useOneCoverForAllEpisodes}
                                onChange={(v) =>
                                    update('useOneCoverForAllEpisodes', v)
                                }
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-nfo-format">
                                {t('nfo-format')}
                            </label>
                            <CustomSelect id="podcast-nfo-format"
                                value={draft.nfoFormat ?? 'off'}
                                options={[
                                    { label: 'No NFO files', value: 'off' },
                                    { label: 'Jellyfin TV-show', value: 'tvshow' },
                                    { label: 'Music album', value: 'album' },
                                ]}
                                onChange={(v) => update('nfoFormat', v)}
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-cover-filename">
                                {t('cover-filename')}
                            </label>
                            <CustomInput id="podcast-cover-filename"
                                placeholder="image"
                                value={draft.coverFilename}
                                onChange={(e) => update('coverFilename', e.target.value)}
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-number-of-podcasts-to-download">
                                {t('number-of-podcasts-to-download')}
                                <SettingsInfoIcon
                                    headerKey="number-of-podcasts-to-download"
                                    textKey="number-of-podcasts-to-download-explanation"
                                />
                            </label>
                            <CustomInput id="podcast-number-of-podcasts-to-download"
                                type="number"
                                value={draft.podcastPrefill}
                                onChange={(e) =>
                                    update(
                                        'podcastPrefill',
                                        Number(e.target.value)
                                    )
                                }
                            />

                            <label className="col-span-2 ui-text" htmlFor="podcast-activated">
                                {t('activated')}
                            </label>
                            <Switcher id="podcast-activated"
                                checked={draft.activated}
                                onChange={(v) =>
                                    update('activated', v)
                                }
                            />
                        </div>
                        )}

                        {activeTab === 'actions' && (
                        <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 items-center">
                            <div className="ui-text">
                                <div>{t('download-all-missing')}</div>
                                <div className="text-xs ui-text-muted">
                                    {t('download-all-missing-explanation')}
                                </div>
                            </div>
                            <CustomButtonSecondary
                                onClick={() => {
                                    downloadAllMissingMutation.mutate(
                                        { params: { path: { id: podcast.id } } },
                                        {
                                            onSuccess: () => {
                                                enqueueSnackbar(t('download-all-missing'), { variant: 'success' })
                                            },
                                        }
                                    )
                                }}
                            >
                                {t('run')}
                            </CustomButtonSecondary>

                            <div className="ui-text">
                                <div>{t('download-range')}</div>
                                <div className="text-xs ui-text-muted">
                                    {t('download-range-explanation')}
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <CustomInput
                                    type="number"
                                    min={1}
                                    className="w-16"
                                    aria-label={t('download-range-from')}
                                    value={rangeFrom}
                                    onChange={(e) =>
                                        setRangeFrom(Math.max(1, Number(e.target.value) || 1))
                                    }
                                />
                                <span className="ui-text-muted">–</span>
                                <CustomInput
                                    type="number"
                                    min={1}
                                    className="w-16"
                                    aria-label={t('download-range-to')}
                                    value={rangeTo}
                                    onChange={(e) =>
                                        setRangeTo(Math.max(1, Number(e.target.value) || 1))
                                    }
                                />
                                <CustomButtonSecondary
                                    onClick={() => {
                                        downloadRangeMutation.mutate(
                                            {
                                                params: { path: { id: podcast.id } },
                                                body: { from: rangeFrom, to: rangeTo },
                                            },
                                            {
                                                onSuccess: () => {
                                                    enqueueSnackbar(t('download-range'), { variant: 'success' })
                                                },
                                            }
                                        )
                                    }}
                                >
                                    {t('run')}
                                </CustomButtonSecondary>
                            </div>

                            <div className="ui-text">
                                <div>{t('redownload-missing-files')}</div>
                                <div className="text-xs ui-text-muted">
                                    {t('redownload-missing-files-explanation')}
                                </div>
                            </div>
                            <CustomButtonSecondary
                                onClick={() => {
                                    resyncFilesMutation.mutate(
                                        { params: { path: { id: podcast.id } } },
                                        {
                                            onSuccess: () => {
                                                enqueueSnackbar(t('redownload-missing-files'), { variant: 'success' })
                                            },
                                        }
                                    )
                                }}
                            >
                                {t('run')}
                            </CustomButtonSecondary>

                            <div className="ui-text">
                                <div>{t('refresh-local-state')}</div>
                                <div className="text-xs ui-text-muted">
                                    {t('refresh-local-state-explanation')}
                                </div>
                            </div>
                            <CustomButtonSecondary
                                onClick={() => {
                                    setConfirmData({
                                        headerText: t('confirm-refresh-local-state-header'),
                                        bodyText: t('confirm-refresh-local-state-body'),
                                        acceptText: t('run'),
                                        rejectText: t('cancel'),
                                        onAccept: () => {
                                            resyncDbMutation.mutate(
                                                { params: { path: { id: podcast.id } } },
                                                {
                                                    onSuccess: (data) => {
                                                        enqueueSnackbar(
                                                            t('affected-n-episodes', { count: data.affected }),
                                                            { variant: 'success' }
                                                        )
                                                    },
                                                }
                                            )
                                            setConfirmOpen(false)
                                        },
                                    })
                                    setConfirmOpen(true)
                                }}
                            >
                                {t('run')}
                            </CustomButtonSecondary>

                            <div className="ui-text">
                                <div>{t('delete-all-downloads')}</div>
                                <div className="text-xs ui-text-muted">
                                    {t('delete-all-downloads-explanation')}
                                </div>
                            </div>
                            <CustomButtonSecondary
                                className="border-(--danger-fg-color)! text-(--danger-fg-color)! hover:border-(--danger-fg-color-hover)! hover:text-(--danger-fg-color-hover)! hover:shadow-[0_2px_16px_var(--danger-fg-color-hover)]!"
                                onClick={() => {
                                    setConfirmData({
                                        headerText: t('confirm-delete-all-downloads-header'),
                                        bodyText: t('confirm-delete-all-downloads-body'),
                                        acceptText: t('delete'),
                                        rejectText: t('cancel'),
                                        onAccept: () => {
                                            deleteAllDownloadsMutation.mutate(
                                                { params: { path: { id: podcast.id } } },
                                                {
                                                    onSuccess: (data) => {
                                                        enqueueSnackbar(
                                                            t('affected-n-episodes', { count: data.affected }),
                                                            { variant: 'success' }
                                                        )
                                                    },
                                                }
                                            )
                                            setConfirmOpen(false)
                                        },
                                    })
                                    setConfirmOpen(true)
                                }}
                            >
                                {t('delete')}
                            </CustomButtonSecondary>
                        </div>
                        )}

                        {confirmData && (
                            <ConfirmModal
                                open={confirmOpen}
                                onOpenChange={setConfirmOpen}
                                {...confirmData}
                            />
                        )}

                <div className="mt-6 flex justify-end gap-3">
                    <DialogClose
                        render={
                            <button type="button" className="ui-text">
                                {t('cancel')}
                            </button>
                        }
                    />

                    {activeTab === 'settings' && (
                        <CustomButtonPrimary onClick={save}>
                            {t('save')}
                        </CustomButtonPrimary>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    )
}
