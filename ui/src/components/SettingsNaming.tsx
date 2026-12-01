import { Info } from 'lucide-react'
import { type FC, useState } from 'react'
import { Controller, type SubmitHandler, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { enqueueSnackbar } from '@/utils/toast'
import type { components } from '../../schema'
import { $api } from '../utils/http'
import { useDebounce } from '../utils/useDebounce'
import { CustomButtonPrimary } from './CustomButtonPrimary'
import { CustomCheckbox } from './CustomCheckbox'
import { CustomInput } from './CustomInput'
import { CustomSelect } from './CustomSelect'
import { EpisodeFormatModal } from './EpisodeFormatModal'
import { IconButton } from './IconButton'
import { Loading } from './Loading'
import { SettingsInfoIcon } from './SettingsInfoIcon'

type SettingsProps = {
    intialSettings: components['schemas']['Setting']
}

export const options = [
    {
        translationKey: 'dash-separated',
        value: 'replace-with-dash',
    },
    {
        translationKey: 'dash-separated-with-space',
        value: 'replace-with-dash-and-underscore',
    },
    {
        translationKey: 'remove',
        value: 'remove',
    },
]

export const SettingsNaming: FC = () => {
    const settings = $api.useQuery('get', '/api/v1/settings')

    if (!settings.data) {
        return <Loading />
    }

    return <Settings intialSettings={settings.data} />
}

const Settings: FC<SettingsProps> = ({ intialSettings }) => {
    const { t } = useTranslation()
    const [infoEpisodeModalOpen, setInfoEpisodeModalOpen] = useState<boolean>(false)
    const [infoPodcastModalOpen, setInfoPodcastModalOpen] = useState<boolean>(false)
    const [resultingPodcastFormat, setResultingPodcastFormat] = useState<string>('')
    const [resultingEpisodeFormat, setResultingEpisodeFormat] = useState<string>('')
    const previewEpisodeFormatMutation = $api.useMutation('post', '/api/v1/episodes/formatting')
    const previewPodcastFormatMutation = $api.useMutation('post', '/api/v1/podcasts/formatting')
    const saveNamingSettingsMutation = $api.useMutation('put', '/api/v1/settings/name')
    const { control, handleSubmit, watch } = useForm<components['schemas']['UpdateNameSettings']>({
        defaultValues: {
            replacementStrategy: intialSettings.replacementStrategy as components['schemas']['ReplacementStrategy'],
            episodeFormat: intialSettings.episodeFormat,
            replaceInvalidCharacters: intialSettings.replaceInvalidCharacters,
            useExistingFilename: intialSettings.useExistingFilename,
            podcastFormat: intialSettings.podcastFormat,
            directPaths: intialSettings.directPaths,
        },
    })

    const episodeFormat = watch('episodeFormat')
    const podcastFormat = watch('podcastFormat')

    useDebounce(
        () => {
            const content = {
                content: episodeFormat,
            }
            previewEpisodeFormatMutation
                .mutateAsync({
                    body: content,
                })
                .then((v) => setResultingEpisodeFormat(v ?? ''))
                .catch((e) => setResultingEpisodeFormat(e.response.data.error))
        },
        2000,
        [episodeFormat],
    )

    useDebounce(
        () => {
            const content = {
                content: podcastFormat,
            }
            previewPodcastFormatMutation
                .mutateAsync({
                    body: content,
                })
                .then((v) => setResultingPodcastFormat(v ?? ''))
                .catch((e) => setResultingPodcastFormat(e.response.data.error))
        },
        2000,
        [podcastFormat],
    )

    const update_settings: SubmitHandler<components['schemas']['UpdateNameSettings']> = (data) => {
        saveNamingSettingsMutation
            .mutateAsync({
                body: data,
            })
            .then(() => {
                enqueueSnackbar(t('settings-saved'), { variant: 'success' })
            })
            .catch((e) => {
                enqueueSnackbar(e.response.data.error, { variant: 'error' })
            })
    }

    return (
        <>
            <EpisodeFormatModal
                heading={t('standard-episode-format')}
                open={infoEpisodeModalOpen}
                onOpenChange={setInfoEpisodeModalOpen}
            >
                <ul className="list-disc ui-text">
                    <li>{'{title}'}</li>
                    <li>{'{date}'}</li>
                    <li>{'{description}'}</li>
                    <li>{'{duration}'}</li>
                    <li>{'{guid}'}</li>
                    <li>{'{url}'}</li>
                </ul>
            </EpisodeFormatModal>
            <EpisodeFormatModal
                heading={t('standard-podcast-format')}
                open={infoPodcastModalOpen}
                onOpenChange={setInfoPodcastModalOpen}
            >
                <ul className="list-disc ui-text">
                    <li>{'{title}'}</li>
                    <li>{'{description}'}</li>
                    <li>{'{language}'}</li>
                    <li>{'{explicit}'}</li>
                    <li>{'{keywords}'}</li>
                </ul>
            </EpisodeFormatModal>
            <form onSubmit={handleSubmit(update_settings)}>
                <div className="grid grid-cols-1 xs:grid-cols-[1fr_auto] items-center gap-2 xs:gap-6 mb-10">
                    <fieldset className="xs:contents mb-4">
                        <legend className="self-start mb-2 xs:mb-0 ui-text">{t('rename-podcasts')}</legend>

                        <div className="flex flex-col gap-2">
                            <div className="flex">
                                <Controller
                                    name="useExistingFilename"
                                    control={control}
                                    render={({ field: { name, onChange, value } }) => (
                                        <CustomCheckbox
                                            id="use-existing-filenames"
                                            name={name}
                                            onChange={onChange}
                                            value={value}
                                        />
                                    )}
                                />

                                <label className="ml-2 text-sm ui-text-muted" htmlFor="use-existing-filenames">
                                    {t('use-existing-filenames')}
                                </label>
                            </div>
                            <div className="flex">
                                <Controller
                                    name="replaceInvalidCharacters"
                                    control={control}
                                    render={({ field: { name, onChange, value } }) => (
                                        <CustomCheckbox
                                            id="replace-invalid-characters"
                                            name={name}
                                            onChange={onChange}
                                            value={value}
                                        />
                                    )}
                                />

                                <label className="ml-2 text-sm ui-text-muted" htmlFor="replace-invalid-characters">
                                    {t('replace-invalid-characters-description')}
                                </label>
                            </div>
                        </div>
                    </fieldset>

                    <div className="flex flex-col gap-2 xs:contents mb-4">
                        <label className="ui-text flex gap-1" htmlFor="colon-replacement">
                            {t('colon-replacement')}
                            <SettingsInfoIcon headerKey="colon-replacement" textKey="colon-replacement-explanation" />
                        </label>

                        <Controller
                            name="replacementStrategy"
                            control={control}
                            render={({ field: { name, onChange, value } }) => (
                                <CustomSelect
                                    id="colon-replacement"
                                    name={name}
                                    options={options}
                                    onChange={onChange}
                                    value={value}
                                />
                            )}
                        />
                    </div>

                    <div className="flex flex-col gap-2 xs:contents mb-4">
                        <span className="flex items-center gap-1">
                            <label className="ui-text" htmlFor="episode-format">
                                {t('standard-episode-format')}
                            </label>
                            <IconButton
                                label={t('show-format-help')}
                                className="ui-icon hover:ui-icon-hover active:scale-95"
                                onClick={() => {
                                    setInfoEpisodeModalOpen(true)
                                }}
                            >
                                <Info size={16} aria-hidden="true" />
                            </IconButton>
                        </span>

                        <Controller
                            name="episodeFormat"
                            control={control}
                            render={({ field: { name, onChange, value } }) => (
                                <CustomInput id="episode-format" name={name} onChange={onChange} value={value} />
                            )}
                        />
                    </div>

                    <div className="flex flex-col gap-2 xs:contents mb-4">
                        <span className="ui-text">{t('sample-episode-format')}</span>
                        <CustomInput value={resultingEpisodeFormat} disabled={true}></CustomInput>
                    </div>

                    <div className="flex flex-col gap-2 xs:contents mb-4">
                        <span className="flex items-center gap-1">
                            <label className="ui-text" htmlFor="podcast-format">
                                {t('standard-podcast-format')}
                            </label>
                            <IconButton
                                label={t('show-format-help')}
                                className="ui-icon hover:ui-icon-hover active:scale-95"
                                onClick={() => setInfoPodcastModalOpen(true)}
                            >
                                <Info size={16} aria-hidden="true" />
                            </IconButton>
                        </span>

                        <Controller
                            name="podcastFormat"
                            control={control}
                            render={({ field: { name, onChange, value } }) => (
                                <CustomInput id="podcast-format" name={name} onChange={onChange} value={value} />
                            )}
                        />
                    </div>

                    <div className="flex flex-col gap-2 xs:contents mb-4">
                        <span className="ui-text">{t('sample-podcast-format')}</span>
                        <CustomInput value={resultingPodcastFormat} disabled={true}></CustomInput>
                    </div>

                    <fieldset className="xs:contents mb-4">
                        <legend className="self-start mb-2 xs:mb-0 ui-text">
                            {t('use-direct-paths')}
                            <SettingsInfoIcon headerKey="use-direct-paths" textKey="use-direct-paths-explanation" />
                        </legend>

                        <div className="flex flex-col gap-2">
                            <div className="flex">
                                <Controller
                                    name="directPaths"
                                    control={control}
                                    render={({ field: { name, onChange, value } }) => (
                                        <CustomCheckbox
                                            id="directPaths"
                                            name={name}
                                            onChange={onChange}
                                            value={value}
                                        />
                                    )}
                                />
                            </div>
                        </div>
                    </fieldset>
                </div>
                <CustomButtonPrimary className="float-right" type="submit">
                    {t('save')}
                </CustomButtonPrimary>
            </form>
        </>
    )
}
