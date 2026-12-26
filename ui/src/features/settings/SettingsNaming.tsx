import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { CustomSelect } from '@/components/CustomSelect'
import { Loading } from '@/components/Loading'
import { SettingsInfoIcon } from '@/components/SettingsInfoIcon'
import { $api, client } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'
import { FormatField } from './FormatField'
import { REPLACEMENT_STRATEGIES } from './replacementStrategies'

type Setting = components['schemas']['Setting']
type NameSettings = components['schemas']['UpdateNameSettings']

const EPISODE_PLACEHOLDERS = ['title', 'episodeNumber', 'date', 'description', 'duration', 'guid', 'url']
const PODCAST_PLACEHOLDERS = ['title', 'description', 'language', 'explicit', 'keywords']

const toNameSettings = (settings: Setting): NameSettings => ({
    replacementStrategy: settings.replacementStrategy as NameSettings['replacementStrategy'],
    episodeFormat: settings.episodeFormat,
    replaceInvalidCharacters: settings.replaceInvalidCharacters,
    useExistingFilename: settings.useExistingFilename,
    podcastFormat: settings.podcastFormat,
    directPaths: settings.directPaths,
})

type CheckboxOptionProps = {
    id: string
    label?: string
    /** Translation keys of the explanation shown behind the info icon. */
    help?: { headerKey: string; textKey: string }
    checked: boolean
    onChange: (checked: boolean) => void
}

const CheckboxOption = ({ id, label, help, checked, onChange }: CheckboxOptionProps) => (
    <div className="flex">
        <CustomCheckbox id={id} value={checked} onChange={onChange} />
        {label && (
            <label className="ml-2 text-sm text-muted-foreground" htmlFor={id}>
                {label}
            </label>
        )}
        {help && <SettingsInfoIcon headerKey={help.headerKey} textKey={help.textKey} />}
    </div>
)

const NamingForm = ({ initial }: { initial: NameSettings }) => {
    const { t } = useTranslation()
    const [settings, setSettings] = useState(initial)
    const update = (patch: Partial<NameSettings>) => setSettings({ ...settings, ...patch })
    const save = useMutation({
        mutationFn: (body: NameSettings) => client.PUT('/api/v1/settings/name', { body }),
        onSuccess: () => enqueueSnackbar(t('settings-saved'), { variant: 'success' }),
    })

    const submit = (event: FormEvent) => {
        event.preventDefault()
        save.mutate(settings)
    }

    return (
        <form onSubmit={submit}>
            <div className="grid grid-cols-1 xs:grid-cols-[1fr_auto] items-center gap-2 xs:gap-6 mb-10">
                <fieldset className="xs:contents mb-4">
                    <legend className="self-start mb-2 xs:mb-0 text-foreground">{t('rename-podcasts')}</legend>
                    <div className="flex flex-col gap-2">
                        <CheckboxOption
                            id="use-existing-filenames"
                            label={t('use-existing-filenames')}
                            help={{
                                headerKey: 'use-existing-filenames',
                                textKey: 'use-existing-filenames-explanation',
                            }}
                            checked={settings.useExistingFilename}
                            onChange={(useExistingFilename) => update({ useExistingFilename })}
                        />
                        <CheckboxOption
                            id="replace-invalid-characters"
                            label={t('replace-invalid-characters-description')}
                            checked={settings.replaceInvalidCharacters}
                            onChange={(replaceInvalidCharacters) => update({ replaceInvalidCharacters })}
                        />
                    </div>
                </fieldset>

                <div className="flex flex-col gap-2 xs:contents mb-4">
                    <span className="flex items-center gap-1">
                        <label className="text-foreground" htmlFor="colon-replacement">
                            {t('colon-replacement')}
                        </label>
                        <SettingsInfoIcon headerKey="colon-replacement" textKey="colon-replacement-explanation" />
                    </span>
                    <CustomSelect
                        id="colon-replacement"
                        options={REPLACEMENT_STRATEGIES}
                        value={settings.replacementStrategy}
                        onChange={(value) =>
                            update({ replacementStrategy: value as NameSettings['replacementStrategy'] })
                        }
                    />
                </div>

                <FormatField
                    id="episode-format"
                    labelKey="standard-episode-format"
                    sampleKey="sample-episode-format"
                    placeholders={EPISODE_PLACEHOLDERS}
                    previewPath="/api/v1/episodes/formatting"
                    value={settings.episodeFormat}
                    onChange={(episodeFormat) => update({ episodeFormat })}
                />
                <FormatField
                    id="podcast-format"
                    labelKey="standard-podcast-format"
                    sampleKey="sample-podcast-format"
                    placeholders={PODCAST_PLACEHOLDERS}
                    previewPath="/api/v1/podcasts/formatting"
                    value={settings.podcastFormat}
                    onChange={(podcastFormat) => update({ podcastFormat })}
                />

                <fieldset className="xs:contents mb-4">
                    <legend className="self-start mb-2 xs:mb-0 text-foreground">
                        {t('use-direct-paths')}
                        <SettingsInfoIcon headerKey="use-direct-paths" textKey="use-direct-paths-explanation" />
                    </legend>
                    <CheckboxOption
                        id="directPaths"
                        checked={settings.directPaths}
                        onChange={(directPaths) => update({ directPaths })}
                    />
                </fieldset>
            </div>
            <CustomButtonPrimary className="float-right" type="submit" loading={save.isPending}>
                {t('save')}
            </CustomButtonPrimary>
        </form>
    )
}

export const SettingsNaming = () => {
    const settings = $api.useQuery('get', '/api/v1/settings')
    return settings.data ? <NamingForm initial={toNameSettings(settings.data)} /> : <Loading />
}
