import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { Loading } from '@/components/Loading'
import { getConfigFromHtmlFile } from '@/lib/config'
import { $api, client } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'
import { IntervalField } from './IntervalField'
import { NFO_FORMATS } from './nfoFormats'
import { NumberSetting, SettingField, SwitchSetting } from './SettingField'

type Setting = components['schemas']['Setting']

const settingsKey = $api.queryOptions('get', '/api/v1/settings').queryKey

const useSaveSettings = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: async (settings: Setting) => {
            const { data } = await client.PUT('/api/v1/settings', { body: settings })
            return data ?? settings
        },
        onSuccess: (saved) => {
            queryClient.setQueryData(settingsKey, saved)
            enqueueSnackbar(t('settings-saved'), { variant: 'success' })
        },
    })
}

/** The form holds unsaved edits; the cached settings stay what the server has until they are saved. */
const SettingsForm = ({ initial }: { initial: Setting }) => {
    const { t } = useTranslation()
    const [settings, setSettings] = useState(initial)
    const runCleanup = $api.useMutation('put', '/api/v1/settings/runcleanup')
    const saveSettings = useSaveSettings()
    const update = (patch: Partial<Setting>) => setSettings({ ...settings, ...patch })

    const submit = (event: FormEvent) => {
        event.preventDefault()
        saveSettings.mutate(settings)
    }

    return (
        <form onSubmit={submit}>
            <div className="grid grid-cols-1 xs:grid-cols-[1fr_auto] items-center gap-2 xs:gap-6 mb-10 text-foreground">
                <SwitchSetting
                    id="auto-cleanup"
                    checked={settings.autoCleanup}
                    onChange={(autoCleanup) => update({ autoCleanup })}
                    action={
                        <CustomButtonSecondary onClick={() => runCleanup.mutate({})}>
                            {t('run-cleanup')}
                        </CustomButtonSecondary>
                    }
                />
                <NumberSetting
                    id="days-to-keep"
                    withHelp
                    value={settings.autoCleanupDays}
                    onChange={(autoCleanupDays) => update({ autoCleanupDays })}
                />
                <SwitchSetting
                    id="auto-update"
                    withHelp
                    checked={settings.autoUpdate}
                    onChange={(autoUpdate) => update({ autoUpdate })}
                />
                <SettingField id="polling-interval" withHelp>
                    <IntervalField
                        id="polling-interval"
                        className="xs:justify-self-end"
                        disabled={!settings.autoUpdate}
                        value={settings.pollingInterval}
                        standardMinutes={getConfigFromHtmlFile()?.pollingIntervalDefault ?? 10080}
                        onChange={(pollingInterval) => update({ pollingInterval })}
                    />
                </SettingField>
                <SwitchSetting
                    id="auto-download"
                    withHelp
                    checked={settings.autoDownload}
                    onChange={(autoDownload) => update({ autoDownload })}
                />
                <SwitchSetting
                    id="episode-numbering"
                    withHelp
                    checked={settings.episodeNumbering ?? false}
                    onChange={(episodeNumbering) => update({ episodeNumbering })}
                />
                <NumberSetting
                    id="first-episode-number"
                    withHelp
                    value={settings.firstEpisodeNumber ?? 0}
                    onChange={(firstEpisodeNumber) => update({ firstEpisodeNumber })}
                />
                <NumberSetting
                    id="number-of-podcasts-to-download"
                    withHelp
                    value={settings.podcastPrefill}
                    onChange={(podcastPrefill) => update({ podcastPrefill })}
                />
                <NumberSetting
                    id="max-parallel-downloads"
                    withHelp
                    min={1}
                    value={settings.maxParallelDownloads ?? 1}
                    onChange={(maxParallelDownloads) => update({ maxParallelDownloads })}
                />
                <SwitchSetting
                    id="auto-transcode-opus"
                    withHelp
                    checked={settings.autoTranscodeOpus}
                    onChange={(autoTranscodeOpus) => update({ autoTranscodeOpus })}
                />
                <SwitchSetting
                    id="normalize-loudness"
                    withHelp
                    checked={settings.normalizeLoudness ?? false}
                    onChange={(normalizeLoudness) => update({ normalizeLoudness })}
                />
                <SwitchSetting
                    id="use-one-cover-for-all-episodes"
                    withHelp
                    checked={settings.useOneCoverForAllEpisodes}
                    onChange={(useOneCoverForAllEpisodes) => update({ useOneCoverForAllEpisodes })}
                />
                <SettingField id="nfo-format">
                    <CustomSelect
                        id="nfo-format"
                        value={settings.nfoFormat ?? 'off'}
                        options={NFO_FORMATS}
                        onChange={(nfoFormat) => update({ nfoFormat })}
                    />
                </SettingField>
                <SettingField id="cover-filename" withHelp>
                    <CustomInput
                        id="cover-filename"
                        placeholder="image"
                        value={settings.coverFilename ?? 'image'}
                        onChange={(event) => update({ coverFilename: event.target.value })}
                    />
                </SettingField>
                <SettingField id="user-agent" withHelp>
                    <CustomInput
                        id="user-agent"
                        placeholder={t('user-agent-default')}
                        value={settings.userAgent ?? ''}
                        onChange={(event) => update({ userAgent: event.target.value || null })}
                    />
                </SettingField>
            </div>

            <CustomButtonPrimary type="submit" className="float-right" loading={saveSettings.isPending}>
                {t('save')}
            </CustomButtonPrimary>
        </form>
    )
}

export const SettingsData = () => {
    const settings = $api.useQuery('get', '/api/v1/settings')
    return settings.data ? <SettingsForm initial={settings.data} /> : <Loading />
}
