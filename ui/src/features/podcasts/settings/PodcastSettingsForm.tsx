import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { Heading3 } from '@/components/Heading3'
import { Switcher } from '@/components/Switcher'
import { IntervalField } from '@/features/settings/IntervalField'
import { NFO_FORMATS } from '@/features/settings/nfoFormats'
import { REPLACEMENT_STRATEGIES } from '@/features/settings/replacementStrategies'
import { getConfigFromHtmlFile } from '@/lib/config'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import { DurationLimitField } from './DurationLimitField'
import { DOWNLOAD_QUALITIES } from './downloadQualities'
import { limitsContradict } from './durationLimit'
import { SettingRow } from './SettingRow'
import type { PodcastSetting } from './usePodcastSettings'

const isTranscriptionEnabled = () => getConfigFromHtmlFile()?.transcriptionEnabled ?? false

type PodcastSettingsFormProps = {
    settings: PodcastSetting
    onSave: (settings: PodcastSetting) => Promise<void>
    isSaving: boolean
    /** The dialog's cancel button, placed next to Save. */
    cancel: React.ReactNode
}

const GroupHeading = ({ children }: { children: string }) => (
    <Heading3 className="col-span-3 mt-4 border-b border-border pb-2">{children}</Heading3>
)

/**
 * The podcast's settings as an editable draft; nothing changes until Save.
 * The server reads some of them only while the podcast overrides the general
 * settings (`activated`); those can only be changed then.
 */
export const PodcastSettingsForm: FC<PodcastSettingsFormProps> = ({ settings, onSave, isSaving, cancel }) => {
    const { t } = useTranslation()
    const [draft, setDraft] = useState(settings)
    const runCleanup = $api.useMutation('put', '/api/v1/settings/runcleanup')
    const instance = $api.useQuery('get', '/api/v1/settings')
    // What "Standard" means for this podcast: the instance's interval.
    const instanceInterval = instance.data?.pollingInterval ?? getConfigFromHtmlFile()?.pollingIntervalDefault ?? 10080

    const update = <K extends keyof PodcastSetting>(key: K, value: PodcastSetting[K]) =>
        setDraft((current) => ({ ...current, [key]: value }))

    const contradictingLimits = limitsContradict(draft.minDurationSeconds, draft.maxDurationSeconds)

    const save = async () => {
        await onSave(draft)
        enqueueSnackbar(t('settings-saved'), { variant: 'success' })
    }

    return (
        <>
            <div className="grid grid-cols-3 gap-5">
                <SettingRow
                    id="podcast-activated"
                    label={t('activated')}
                    help={{ headerKey: 'activated', textKey: 'activated-explanation' }}
                >
                    <Switcher
                        id="podcast-activated"
                        checked={draft.activated}
                        onChange={(v) => update('activated', v)}
                    />
                </SettingRow>

                <GroupHeading>{t('settings-group-downloading')}</GroupHeading>
                <SettingRow id="podcast-auto-update" label={t('auto-update')}>
                    <Switcher
                        id="podcast-auto-update"
                        checked={draft.autoUpdate}
                        onChange={(v) => update('autoUpdate', v)}
                    />
                </SettingRow>

                <SettingRow
                    id="podcast-polling-interval"
                    label={t('polling-interval')}
                    help={{ headerKey: 'polling-interval', textKey: 'podcast-polling-interval-explanation' }}
                >
                    <IntervalField
                        id="podcast-polling-interval"
                        // The amount and its unit need the whole width of a phone.
                        className="max-sm:col-span-3"
                        value={draft.pollingInterval}
                        standardMinutes={instanceInterval}
                        onChange={(v) => update('pollingInterval', v)}
                    />
                </SettingRow>

                <SettingRow id="podcast-auto-download" label={t('auto-download')}>
                    <Switcher
                        id="podcast-auto-download"
                        checked={draft.autoDownload}
                        onChange={(v) => update('autoDownload', v)}
                    />
                </SettingRow>

                <SettingRow
                    id="podcast-number-of-podcasts-to-download"
                    label={t('number-of-podcasts-to-download')}
                    help={{
                        headerKey: 'number-of-podcasts-to-download',
                        textKey: 'number-of-podcasts-to-download-explanation',
                    }}
                >
                    <CustomInput
                        id="podcast-number-of-podcasts-to-download"
                        className="disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!draft.activated}
                        type="number"
                        value={draft.podcastPrefill}
                        onChange={(e) => update('podcastPrefill', Number(e.target.value))}
                    />
                </SettingRow>

                <SettingRow
                    id="podcast-download-quality"
                    label={t('download-quality')}
                    help={{ headerKey: 'download-quality', textKey: 'download-quality-explanation' }}
                >
                    <CustomSelect
                        id="podcast-download-quality"
                        className="max-w-full"
                        disabled={!draft.activated}
                        value={draft.downloadQuality ?? 'audio'}
                        options={DOWNLOAD_QUALITIES}
                        onChange={(v) => update('downloadQuality', v)}
                    />
                </SettingRow>

                <SettingRow
                    id="podcast-min-duration"
                    label={t('min-duration')}
                    help={{ headerKey: 'min-duration', textKey: 'min-duration-explanation' }}
                >
                    <DurationLimitField
                        id="podcast-min-duration"
                        seconds={draft.minDurationSeconds}
                        onChange={(v) => update('minDurationSeconds', v)}
                    />
                </SettingRow>

                <SettingRow
                    id="podcast-max-duration"
                    label={t('max-duration')}
                    help={{ headerKey: 'max-duration', textKey: 'max-duration-explanation' }}
                >
                    <DurationLimitField
                        id="podcast-max-duration"
                        seconds={draft.maxDurationSeconds}
                        onChange={(v) => update('maxDurationSeconds', v)}
                    />
                </SettingRow>

                {contradictingLimits && (
                    <p className="col-span-3 text-sm text-destructive" role="alert">
                        {t('duration-limits-invalid')}
                    </p>
                )}

                {isTranscriptionEnabled() && (
                    <SettingRow id="podcast-auto-transcribe" label={t('auto-transcribe')}>
                        <Switcher
                            id="podcast-auto-transcribe"
                            checked={draft.autoTranscribe}
                            onChange={(v) => update('autoTranscribe', v)}
                        />
                    </SettingRow>
                )}

                <GroupHeading>{t('settings-group-naming')}</GroupHeading>
                <SettingRow
                    id="podcast-first-episode-number"
                    label={t('first-episode-number')}
                    help={{ headerKey: 'first-episode-number', textKey: 'podcast-first-episode-number-explanation' }}
                >
                    <CustomInput
                        id="podcast-first-episode-number"
                        type="number"
                        min={0}
                        // Empty: the number from the general settings.
                        placeholder={String(instance.data?.firstEpisodeNumber ?? 0)}
                        value={draft.firstEpisodeNumber ?? ''}
                        onChange={(e) => {
                            const typed = Number.parseInt(e.target.value, 10)
                            update('firstEpisodeNumber', Number.isNaN(typed) ? null : Math.max(0, typed))
                        }}
                    />
                </SettingRow>

                <SettingRow
                    id="podcast-colon-replacement"
                    label={t('colon-replacement')}
                    help={{ headerKey: 'colon-replacement', textKey: 'colon-replacement-explanation' }}
                >
                    <CustomSelect
                        id="podcast-colon-replacement"
                        className="max-w-full"
                        disabled={!draft.activated}
                        options={REPLACEMENT_STRATEGIES}
                        value={draft.replacementStrategy}
                        onChange={(v) => update('replacementStrategy', v)}
                    />
                </SettingRow>

                <GroupHeading>{t('settings-group-covers')}</GroupHeading>
                <SettingRow
                    id="podcast-episode-numbering"
                    label={t('episode-numbering')}
                    help={{ headerKey: 'episode-numbering', textKey: 'episode-numbering-explanation' }}
                >
                    <Switcher
                        id="podcast-episode-numbering"
                        checked={draft.episodeNumbering}
                        onChange={(v) => update('episodeNumbering', v)}
                    />
                </SettingRow>

                <SettingRow
                    id="podcast-use-one-cover-for-all-episodes"
                    label={t('use-one-cover-for-all-episodes')}
                    help={{
                        headerKey: 'use-one-cover-for-all-episodes',
                        textKey: 'use-one-cover-for-all-episodes-explanation',
                    }}
                >
                    <Switcher
                        id="podcast-use-one-cover-for-all-episodes"
                        disabled={!draft.activated}
                        checked={draft.useOneCoverForAllEpisodes}
                        onChange={(v) => update('useOneCoverForAllEpisodes', v)}
                    />
                </SettingRow>

                <SettingRow id="podcast-cover-filename" label={t('cover-filename')}>
                    <CustomInput
                        id="podcast-cover-filename"
                        className="disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!draft.activated}
                        placeholder="image"
                        value={draft.coverFilename}
                        onChange={(e) => update('coverFilename', e.target.value)}
                    />
                </SettingRow>

                <SettingRow id="podcast-nfo-format" label={t('nfo-format')}>
                    <CustomSelect
                        id="podcast-nfo-format"
                        className="max-w-full"
                        disabled={!draft.activated}
                        value={draft.nfoFormat ?? 'off'}
                        options={NFO_FORMATS}
                        onChange={(v) => update('nfoFormat', v)}
                    />
                </SettingRow>

                <GroupHeading>{t('settings-group-cleanup')}</GroupHeading>
                <span className="text-foreground">{t('auto-cleanup')}</span>
                <CustomButtonSecondary onClick={() => runCleanup.mutate({})}>{t('run-cleanup')}</CustomButtonSecondary>
                <Switcher
                    checked={draft.autoCleanup}
                    aria-label={t('auto-cleanup')}
                    onChange={(v) => update('autoCleanup', v)}
                />

                <SettingRow
                    id="podcast-days-to-keep"
                    label={t('days-to-keep')}
                    help={{ headerKey: 'days-to-keep', textKey: 'days-to-keep-explanation' }}
                >
                    <CustomInput
                        id="podcast-days-to-keep"
                        type="number"
                        value={draft.autoCleanupDays}
                        onChange={(e) => update('autoCleanupDays', Number(e.target.value))}
                    />
                </SettingRow>
            </div>

            <div className="mt-6 flex justify-end gap-3">
                {cancel}
                <CustomButtonPrimary onClick={save} disabled={isSaving || contradictingLimits}>
                    {t('save')}
                </CustomButtonPrimary>
            </div>
        </>
    )
}
