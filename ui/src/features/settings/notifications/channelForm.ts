import type { components } from '../../../../schema'

export type ChannelConfig = components['schemas']['ChannelConfig']
export type ChannelKind = ChannelConfig['kind']
export type Channel = components['schemas']['NotificationChannelDto']
export type ChannelInput = components['schemas']['NotificationChannelInput']

/** What the server sends instead of a secret; sending it back keeps the secret. */
export const MASKED_SECRET = '••••••••'

export const CHANNEL_KINDS: ReadonlyArray<{ value: ChannelKind; label: string }> = [
    { value: 'ntfy', label: 'ntfy' },
    { value: 'gotify', label: 'Gotify' },
    { value: 'telegram', label: 'Telegram' },
    { value: 'webhook', label: 'Webhook' },
]

export const kindLabel = (kind: ChannelKind) => CHANNEL_KINDS.find((k) => k.value === kind)?.label ?? kind

export const emptyConfig = (kind: ChannelKind): ChannelConfig => {
    switch (kind) {
        case 'ntfy':
            return { kind, topicUrl: '', token: null }
        case 'gotify':
            return { kind, url: '', token: '' }
        case 'telegram':
            return { kind, botToken: '', chatId: '' }
        case 'webhook':
            return { kind, url: '' }
    }
}

/** Where PodFetch runs, so notifications can link back to it. */
export const defaultLinkBase = (apiUrl: string) => `${apiUrl.replace(/\/+$/, '')}/`

export const newChannel = (kind: ChannelKind, linkBaseUrl: string): ChannelInput => ({
    name: kindLabel(kind),
    config: emptyConfig(kind),
    linkBaseUrl,
    enabled: true,
    onNewEpisode: true,
    onDownloadFailed: true,
})

export const toInput = (channel: Channel): ChannelInput => ({
    name: channel.name,
    config: channel.config,
    linkBaseUrl: channel.linkBaseUrl ?? '',
    enabled: channel.enabled,
    onNewEpisode: channel.onNewEpisode,
    onDownloadFailed: channel.onDownloadFailed,
})

const host = (url: string) => {
    try {
        return new URL(url).host
    } catch {
        return url
    }
}

/** A short line saying where a channel sends to, without secrets. */
export const describeTarget = (config: ChannelConfig): string => {
    switch (config.kind) {
        case 'ntfy': {
            try {
                const url = new URL(config.topicUrl)
                const topic = url.pathname.split('/').filter(Boolean).pop() ?? ''
                return `${url.host} · ${topic}`
            } catch {
                return config.topicUrl
            }
        }
        case 'gotify':
            return host(config.url)
        case 'telegram':
            return `Chat ${config.chatId}`
        case 'webhook':
            return host(config.url)
    }
}

/** Whether every required field has a value; the server checks the rest. */
export const isComplete = (input: ChannelInput): boolean => {
    const filled = (value: string | null | undefined) => (value ?? '').trim().length > 0
    if (!filled(input.name)) return false
    const config = input.config
    switch (config.kind) {
        case 'ntfy':
            return filled(config.topicUrl)
        case 'gotify':
            return filled(config.url) && filled(config.token)
        case 'telegram':
            return filled(config.botToken) && filled(config.chatId)
        case 'webhook':
            return filled(config.url)
    }
}

/** The server's reason from a failed request ("Request failed: Bad Request: …"). */
export const serverReason = (error: unknown): string | undefined => {
    if (!(error instanceof Error)) return undefined
    return error.message.replace(/^Request failed:\s*/, '').replace(/^Bad Request:\s*/, '') || undefined
}
