import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { SettingsInfoIcon } from '@/components/SettingsInfoIcon'
import { Switcher } from '@/components/Switcher'
import { $api } from '@/lib/http'
import { useSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'

type Setting = components['schemas']['Setting']

export const Settings = () => {
    const { enqueueSnackbar } = useSnackbar()
    const settingsModel = $api.useQuery('get', '/api/v1/settings')
    const settingsQueryKey = $api.queryOptions('get', '/api/v1/settings').queryKey
    const runCleanupMutation = $api.useMutation('put', '/api/v1/settings/runcleanup')
    const saveSettingsMutation = $api.useMutation('put', '/api/v1/settings')
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    // Unsaved edits live here; the cached settings stay what the server has.
    const [draft, setDraft] = useState<Setting>()
    const settings = draft ?? settingsModel.data
    const update = (patch: Partial<Setting>) => {
        if (settings) {
            setDraft({ ...settings, ...patch })
        }
    }

    return (
        <div>
            <div className="grid grid-cols-1 xs:grid-cols-[1fr_auto] items-center gap-2 xs:gap-6 mb-10 ui-text">
                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <div>
                        <label className="mr-6" htmlFor="auto-cleanup">
                            {t('auto-cleanup')}
                        </label>
                        <CustomButtonSecondary
                            onClick={() => {
                                runCleanupMutation.mutate({})
                            }}
                        >
                            {t('run-cleanup')}
                        </CustomButtonSecondary>
                    </div>
                    <Switcher
                        checked={settings?.autoCleanup}
                        loading={settingsModel.isLoading}
                        className="xs:justify-self-end"
                        id="auto-cleanup"
                        onChange={() => {
                            update({ autoCleanup: !settings?.autoCleanup })
                        }}
                    />
                </div>

                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="days-to-keep" className="flex gap-1">
                        {t('days-to-keep')}{' '}
                        <SettingsInfoIcon headerKey="days-to-keep" textKey="days-to-keep-explanation" />
                    </label>
                    <CustomInput
                        loading={settingsModel.isLoading}
                        className="w-20"
                        id="days-to-keep"
                        onChange={(e) => {
                            update({ autoCleanupDays: parseInt(e.target.value, 10) })
                        }}
                        type="number"
                        value={settings?.autoCleanupDays}
                    />
                </div>

                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="auto-update" className="flex gap-1">
                        {t('auto-update')}{' '}
                        <SettingsInfoIcon headerKey="auto-update" textKey="auto-update-explanation" />
                    </label>
                    <Switcher
                        loading={settingsModel.isLoading}
                        checked={settings?.autoUpdate}
                        className="xs:justify-self-end"
                        id="auto-update"
                        onChange={() => {
                            update({ autoUpdate: !settings?.autoUpdate })
                        }}
                    />
                </div>

                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="auto-download" className="flex gap-1">
                        {t('auto-download')}{' '}
                        <SettingsInfoIcon headerKey="auto-download" textKey="auto-download-explanation" />
                    </label>
                    <Switcher
                        loading={settingsModel.isLoading}
                        checked={settings?.autoDownload}
                        className="xs:justify-self-end"
                        id="auto-download"
                        onChange={() => {
                            update({ autoDownload: !settings?.autoDownload })
                        }}
                    />
                </div>

                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="episode-numbering" className="flex gap-1">
                        {t('episode-numbering')}{' '}
                        <SettingsInfoIcon headerKey="episode-numbering" textKey="episode-numbering-explanation" />
                    </label>
                    <Switcher
                        loading={settingsModel.isLoading}
                        checked={settings?.episodeNumbering}
                        className="xs:justify-self-end"
                        id="episode-numbering"
                        onChange={() => {
                            update({ episodeNumbering: !settings?.episodeNumbering })
                        }}
                    />
                </div>

                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="number-of-podcasts-to-download" className="flex gap-1">
                        {t('number-of-podcasts-to-download')}{' '}
                        <SettingsInfoIcon
                            headerKey="number-of-podcasts-to-download"
                            textKey="number-of-podcasts-to-download-explanation"
                        />
                    </label>
                    <CustomInput
                        loading={settingsModel.isLoading}
                        className="w-20"
                        id="number-of-podcasts-to-download"
                        onChange={(e) => {
                            update({ podcastPrefill: parseInt(e.target.value, 10) })
                        }}
                        type="number"
                        value={settings?.podcastPrefill}
                    />
                </div>
                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="max-parallel-downloads" className="flex gap-1">
                        {t('max-parallel-downloads')}{' '}
                        <SettingsInfoIcon
                            headerKey="max-parallel-downloads"
                            textKey="max-parallel-downloads-explanation"
                        />
                    </label>
                    <CustomInput
                        loading={settingsModel.isLoading}
                        className="w-20"
                        id="max-parallel-downloads"
                        min={1}
                        onChange={(e) => {
                            update({ maxParallelDownloads: Math.max(1, parseInt(e.target.value, 10) || 1) })
                        }}
                        type="number"
                        value={settings?.maxParallelDownloads}
                    />
                </div>
                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="auto-transcode-opus" className="flex gap-1">
                        {t('auto-transcode-opus')}{' '}
                        <SettingsInfoIcon headerKey="auto-transcode-opus" textKey="auto-transcode-opus-explanation" />
                    </label>
                    <Switcher
                        loading={settingsModel.isLoading}
                        checked={settings?.autoTranscodeOpus}
                        className="xs:justify-self-end"
                        id="auto-transcode-opus"
                        onChange={() => {
                            update({ autoTranscodeOpus: !settings?.autoTranscodeOpus })
                        }}
                    />
                </div>
                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="use-one-cover-for-all-episodes" className="flex gap-1">
                        {t('use-one-cover-for-all-episodes')}{' '}
                        <SettingsInfoIcon
                            headerKey="use-one-cover-for-all-episodes"
                            textKey="use-one-cover-for-all-episodes-explanation"
                        />
                    </label>
                    <Switcher
                        loading={settingsModel.isLoading}
                        checked={settings?.useOneCoverForAllEpisodes}
                        className="xs:justify-self-end"
                        id="use-one-cover-for-all-episodes"
                        onChange={() => {
                            update({ useOneCoverForAllEpisodes: !settings?.useOneCoverForAllEpisodes })
                        }}
                    />
                </div>
                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="nfo-format" className="flex gap-1">
                        {t('nfo-format')}
                    </label>
                    <CustomSelect
                        id="nfo-format"
                        value={settings?.nfoFormat ?? 'off'}
                        options={[
                            { label: 'No NFO files', value: 'off' },
                            { label: 'Jellyfin TV-show', value: 'tvshow' },
                            { label: 'Music album', value: 'album' },
                        ]}
                        onChange={(v) => {
                            update({ nfoFormat: v })
                        }}
                    />
                </div>
                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <label htmlFor="cover-filename" className="flex gap-1">
                        {t('cover-filename')}
                        <SettingsInfoIcon headerKey="cover-filename" textKey="cover-filename-explanation" />
                    </label>
                    <CustomInput
                        loading={settingsModel.isLoading}
                        id="cover-filename"
                        placeholder="image"
                        onChange={(e) => {
                            update({ coverFilename: e.target.value })
                        }}
                        value={settings?.coverFilename ?? 'image'}
                    />
                </div>
            </div>

            <CustomButtonPrimary
                loading={settingsModel.isLoading}
                className="float-right"
                onClick={() => {
                    if (!settings) {
                        return
                    }
                    saveSettingsMutation
                        .mutateAsync({
                            body: settings,
                        })
                        .then((saved) => {
                            queryClient.setQueryData(settingsQueryKey, saved ?? settings)
                            setDraft(undefined)
                            enqueueSnackbar(t('settings-saved'), { variant: 'success' })
                        })
                }}
            >
                {t('save')}
            </CustomButtonPrimary>
        </div>
    )
}
