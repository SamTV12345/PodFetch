import { useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomInput } from '@/components/CustomInput'
import { Loading } from '@/components/Loading'
import { updateConfigInHtmlFile } from '@/lib/config'
import { APIError } from '@/lib/errors'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'
import { SettingField, SwitchSetting } from './SettingField'

type TranscriptionSettings = components['schemas']['TranscriptionSettingsDto']

const PATH = '/api/v1/settings/transcription'
const FIELD = 'w-full xs:w-72 disabled:cursor-not-allowed disabled:opacity-50'

/** Says why a field can't be changed. */
const FixedHint = ({ variable }: { variable: string }) => {
    const { t } = useTranslation()
    return <p className="text-xs text-muted-foreground">{t('set-by-environment-variable', { variable })}</p>
}

const TranscriptionForm = ({ initial }: { initial: TranscriptionSettings }) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const [baseUrl, setBaseUrl] = useState(initial.baseUrl)
    const [model, setModel] = useState(initial.model)
    const [timeoutSeconds, setTimeoutSeconds] = useState(String(initial.timeoutSeconds))
    const [apiKey, setApiKey] = useState('')
    const [removeKey, setRemoveKey] = useState(false)
    const save = $api.useMutation('put', PATH, {
        onSuccess: (saved) => {
            setBaseUrl(saved.baseUrl)
            setModel(saved.model)
            setApiKey('')
            setRemoveKey(false)
            queryClient.setQueryData($api.queryOptions('get', PATH).queryKey, saved)
            void queryClient.invalidateQueries({ queryKey: getKey(PATH) })
            // The rest of the page asks this whether to offer transcriptions.
            updateConfigInHtmlFile({ transcriptionEnabled: saved.baseUrl !== '' })
            enqueueSnackbar(t('settings-saved'), { variant: 'success' })
        },
        // The HTTP client shows the errors that have a translation itself.
        onError: (error: unknown) => {
            if (!(error instanceof APIError)) enqueueSnackbar(t('UNKNOWN_ERROR'), { variant: 'error' })
        },
    })

    const submit = (event: FormEvent) => {
        event.preventDefault()
        save.mutate({
            body: {
                baseUrl,
                model,
                timeoutSeconds: Number.parseInt(timeoutSeconds, 10),
                // null keeps the stored key.
                apiKey: removeKey ? '' : apiKey || null,
            },
        })
    }

    return (
        <form onSubmit={submit}>
            <p className="mb-6 text-sm text-muted-foreground">{t('transcription-settings-description')}</p>
            <div className="grid grid-cols-1 xs:grid-cols-[1fr_auto] items-center gap-2 xs:gap-6 mb-10 text-foreground">
                <SettingField id="transcription-base-url" withHelp>
                    <div className="flex flex-col gap-1">
                        <CustomInput
                            id="transcription-base-url"
                            className={FIELD}
                            type="url"
                            placeholder="http://speaches:8000"
                            value={baseUrl}
                            disabled={initial.baseUrlFixed}
                            onChange={(event) => setBaseUrl(event.target.value)}
                        />
                        {initial.baseUrlFixed && <FixedHint variable="TRANSCRIPTION_API_BASE_URL" />}
                    </div>
                </SettingField>
                <SettingField id="transcription-model" withHelp>
                    <div className="flex flex-col gap-1">
                        <CustomInput
                            id="transcription-model"
                            className={FIELD}
                            placeholder="whisper-1"
                            value={model}
                            disabled={initial.modelFixed}
                            onChange={(event) => setModel(event.target.value)}
                        />
                        {initial.modelFixed && <FixedHint variable="TRANSCRIPTION_MODEL" />}
                    </div>
                </SettingField>
                <SettingField id="transcription-api-key" withHelp>
                    <div className="flex flex-col gap-1">
                        <CustomInput
                            id="transcription-api-key"
                            className={FIELD}
                            type="password"
                            autoComplete="new-password"
                            placeholder={initial.hasApiKey ? t('transcription-api-key-stored') : undefined}
                            value={apiKey}
                            disabled={initial.apiKeyFixed || removeKey}
                            onChange={(event) => setApiKey(event.target.value)}
                        />
                        {initial.apiKeyFixed && <FixedHint variable="TRANSCRIPTION_API_KEY" />}
                    </div>
                </SettingField>
                {initial.hasApiKey && !initial.apiKeyFixed && (
                    <SwitchSetting id="transcription-remove-api-key" checked={removeKey} onChange={setRemoveKey} />
                )}
                <SettingField id="transcription-timeout" withHelp>
                    <div className="flex flex-col gap-1">
                        <CustomInput
                            id="transcription-timeout"
                            className={FIELD}
                            type="number"
                            min={1}
                            max={2147483647}
                            required
                            value={timeoutSeconds}
                            disabled={initial.timeoutFixed}
                            onChange={(event) => setTimeoutSeconds(event.target.value)}
                        />
                        {initial.timeoutFixed && <FixedHint variable="TRANSCRIPTION_TIMEOUT_SECONDS" />}
                    </div>
                </SettingField>
            </div>
            <CustomButtonPrimary type="submit" className="float-right" loading={save.isPending}>
                {t('save')}
            </CustomButtonPrimary>
        </form>
    )
}

/** The service that writes transcripts, for the whole server. */
export const SettingsTranscription = () => {
    const { data } = $api.useQuery('get', PATH)
    return data ? <TranscriptionForm initial={data} /> : <Loading />
}
