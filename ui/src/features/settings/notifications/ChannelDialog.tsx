import { type FormEvent, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { CustomInput } from '@/components/CustomInput'
import { SegmentedControl } from '@/components/SegmentedControl'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
    CHANNEL_KINDS,
    type ChannelConfig,
    type ChannelInput,
    type ChannelKind,
    emptyConfig,
    isComplete,
    kindLabel,
} from './channelForm'

type ChannelDialogProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** The channel to change, or a new one. */
    initial: ChannelInput
    editing: boolean
    saving: boolean
    error?: string
    onSave: (input: ChannelInput) => void
}

const Field = ({ id, label, hint, children }: { id: string; label: string; hint?: ReactNode; children: ReactNode }) => (
    <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-foreground" htmlFor={id}>
            {label}
        </label>
        {children}
        {hint && (
            <p className="text-xs text-muted-foreground" id={`${id}-hint`}>
                {hint}
            </p>
        )}
    </div>
)

/** Adds or changes a notification channel. Mounted fresh for each channel. */
export const ChannelDialog = ({ open, onOpenChange, initial, editing, saving, error, onSave }: ChannelDialogProps) => {
    const { t } = useTranslation()
    const [input, setInput] = useState(initial)
    const config = input.config
    const setConfig = (next: ChannelConfig) => setInput({ ...input, config: next })
    const changeKind = (kind: ChannelKind) => {
        // A new channel named after its kind follows the kind.
        const named = CHANNEL_KINDS.some((k) => k.label === input.name)
        setInput({ ...input, config: emptyConfig(kind), name: named ? kindLabel(kind) : input.name })
    }

    const submit = (event: FormEvent) => {
        event.preventDefault()
        onSave(input)
    }

    const text = (id: string, value: string, onChange: (v: string) => void, extra: object = {}) => (
        <CustomInput
            id={id}
            aria-describedby={`${id}-hint`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoComplete="off"
            {...extra}
        />
    )
    const secret = (id: string, value: string, onChange: (v: string) => void) =>
        text(id, value, onChange, { type: 'password', spellCheck: false })

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-full max-w-lg sm:max-w-lg">
                <DialogTitle>{t(editing ? 'channel-edit' : 'channel-add')}</DialogTitle>
                <DialogDescription>{t('channel-dialog-description')}</DialogDescription>
                <form onSubmit={submit} className="flex flex-col gap-5">
                    {!editing && (
                        <SegmentedControl
                            label={t('channel-kind')}
                            options={CHANNEL_KINDS}
                            value={config.kind}
                            onChange={changeKind}
                            className="self-start"
                        />
                    )}

                    <Field id="channel-name" label={t('channel-name')}>
                        {text('channel-name', input.name, (name) => setInput({ ...input, name }))}
                    </Field>

                    {config.kind === 'ntfy' && (
                        <>
                            <Field
                                id="channel-topic"
                                label={t('channel-ntfy-topic')}
                                hint={t('channel-ntfy-topic-hint')}
                            >
                                {text('channel-topic', config.topicUrl, (topicUrl) =>
                                    setConfig({ ...config, topicUrl }),
                                )}
                            </Field>
                            <Field
                                id="channel-token"
                                label={t('channel-ntfy-token')}
                                hint={t('channel-ntfy-token-hint')}
                            >
                                {secret('channel-token', config.token ?? '', (token) =>
                                    setConfig({ ...config, token: token || null }),
                                )}
                            </Field>
                        </>
                    )}

                    {config.kind === 'gotify' && (
                        <>
                            <Field id="channel-url" label={t('channel-gotify-url')}>
                                {text('channel-url', config.url, (url) => setConfig({ ...config, url }), {
                                    placeholder: 'https://gotify.example.com',
                                })}
                            </Field>
                            <Field
                                id="channel-token"
                                label={t('channel-gotify-token')}
                                hint={t('channel-gotify-token-hint')}
                            >
                                {secret('channel-token', config.token, (token) => setConfig({ ...config, token }))}
                            </Field>
                        </>
                    )}

                    {config.kind === 'telegram' && (
                        <>
                            <Field
                                id="channel-bot-token"
                                label={t('channel-telegram-bot-token')}
                                hint={t('channel-telegram-bot-token-hint')}
                            >
                                {secret('channel-bot-token', config.botToken, (botToken) =>
                                    setConfig({ ...config, botToken }),
                                )}
                            </Field>
                            <Field
                                id="channel-chat-id"
                                label={t('channel-telegram-chat-id')}
                                hint={t('channel-telegram-chat-id-hint')}
                            >
                                {text('channel-chat-id', config.chatId, (chatId) => setConfig({ ...config, chatId }))}
                            </Field>
                        </>
                    )}

                    {config.kind === 'webhook' && (
                        <Field id="channel-url" label={t('channel-webhook-url')} hint={t('channel-webhook-url-hint')}>
                            {text('channel-url', config.url, (url) => setConfig({ ...config, url }), {
                                placeholder: 'https://hooks.example.com/podfetch',
                            })}
                        </Field>
                    )}

                    <fieldset className="flex flex-col gap-2">
                        <legend className="mb-1.5 text-sm font-medium text-foreground">{t('channel-events')}</legend>
                        <div className="flex items-center gap-2 text-sm text-foreground">
                            <CustomCheckbox
                                id="channel-on-new-episode"
                                value={input.onNewEpisode}
                                onChange={(onNewEpisode) => setInput({ ...input, onNewEpisode })}
                            />
                            <label htmlFor="channel-on-new-episode">{t('channel-event-new-episode')}</label>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-foreground">
                            <CustomCheckbox
                                id="channel-on-download-failed"
                                value={input.onDownloadFailed}
                                onChange={(onDownloadFailed) => setInput({ ...input, onDownloadFailed })}
                            />
                            <label htmlFor="channel-on-download-failed">{t('channel-event-download-failed')}</label>
                        </div>
                    </fieldset>

                    <Field id="channel-link" label={t('channel-link')} hint={t('channel-link-hint')}>
                        {text('channel-link', input.linkBaseUrl ?? '', (linkBaseUrl) =>
                            setInput({ ...input, linkBaseUrl }),
                        )}
                    </Field>

                    {error && (
                        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                            {error}
                        </p>
                    )}

                    <div className="flex justify-end gap-2">
                        <CustomButtonSecondary type="button" onClick={() => onOpenChange(false)}>
                            {t('cancel')}
                        </CustomButtonSecondary>
                        <CustomButtonPrimary type="submit" disabled={!isComplete(input)} loading={saving}>
                            {t('save')}
                        </CustomButtonPrimary>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
