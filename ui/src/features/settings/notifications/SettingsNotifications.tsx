import { useQueryClient } from '@tanstack/react-query'
import { Bell, Link2, Plus, Send, Webhook } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/Chip'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { EmptyState } from '@/components/EmptyState'
import { Switcher } from '@/components/Switcher'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { $api, apiURL } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import { ChannelDialog } from './ChannelDialog'
import {
    type Channel,
    type ChannelInput,
    type ChannelKind,
    defaultLinkBase,
    describeTarget,
    kindLabel,
    newChannel,
    serverReason,
    toInput,
} from './channelForm'

const KIND_ICONS: Record<ChannelKind, typeof Bell> = {
    ntfy: Bell,
    gotify: Bell,
    telegram: Send,
    webhook: Webhook,
}

const CHANNELS = '/api/v1/notifications/channels'

type Editing = { channel?: Channel; key: number }

/** Where notifications go: any number of ntfy, Gotify, Telegram and webhook channels. */
export const SettingsNotifications = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const channels = $api.useQuery('get', CHANNELS)
    const create = $api.useMutation('post', CHANNELS)
    const update = $api.useMutation('put', '/api/v1/notifications/channels/{id}')
    const remove = $api.useMutation('delete', '/api/v1/notifications/channels/{id}')
    const test = $api.useMutation('post', '/api/v1/notifications/channels/{id}/test')
    const [editing, setEditing] = useState<Editing>()
    const [deleting, setDeleting] = useState<Channel>()
    const [testingId, setTestingId] = useState<string>()

    const refresh = () => queryClient.invalidateQueries({ queryKey: getKey(CHANNELS) })
    const saveError = serverReason(editing?.channel ? update.error : create.error)

    const openDialog = (channel?: Channel) => {
        create.reset()
        update.reset()
        setEditing({ channel, key: Date.now() })
    }

    const save = (input: ChannelInput) => {
        const done = {
            onSuccess: () => {
                enqueueSnackbar(t('channel-saved', { name: input.name.trim() }), { variant: 'success' })
                setEditing(undefined)
                void refresh()
            },
        }
        if (editing?.channel) {
            update.mutate({ params: { path: { id: editing.channel.id } }, body: input }, done)
        } else {
            create.mutate({ body: input }, done)
        }
    }

    const toggle = (channel: Channel, enabled: boolean) =>
        update.mutate(
            { params: { path: { id: channel.id } }, body: { ...toInput(channel), enabled } },
            { onSuccess: () => void refresh() },
        )

    const sendTest = (channel: Channel) => {
        setTestingId(channel.id)
        test.mutate(
            { params: { path: { id: channel.id } } },
            {
                onSuccess: (result) =>
                    result.success
                        ? enqueueSnackbar(t('channel-test-sent', { name: channel.name }), { variant: 'success' })
                        : enqueueSnackbar(t('channel-test-failed', { name: channel.name, error: result.error ?? '' }), {
                              variant: 'error',
                          }),
                onSettled: () => setTestingId(undefined),
            },
        )
    }

    const confirmDelete = () => {
        const channel = deleting
        if (!channel) return
        setDeleting(undefined)
        remove.mutate(
            { params: { path: { id: channel.id } } },
            {
                onSuccess: () => {
                    enqueueSnackbar(t('channel-deleted', { name: channel.name }), { variant: 'success' })
                    void refresh()
                },
            },
        )
    }

    const list = channels.data ?? []

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <p className="max-w-xl text-sm text-muted-foreground">{t('channels-description')}</p>
                {list.length > 0 && (
                    <CustomButtonPrimary className="flex items-center gap-1.5" onClick={() => openDialog()}>
                        <Plus size={16} aria-hidden="true" />
                        {t('channel-add')}
                    </CustomButtonPrimary>
                )}
            </div>

            {channels.isPending ? (
                <ul className="flex flex-col gap-3">
                    {placeholderKeys(2).map((key) => (
                        <li key={key}>
                            <LoadingSkeletonSpan height="72px" loading />
                        </li>
                    ))}
                </ul>
            ) : list.length === 0 ? (
                <EmptyState
                    icon={<Bell size={22} aria-hidden="true" />}
                    title={t('channels-empty')}
                    description={t('channels-empty-description')}
                    action={
                        <CustomButtonPrimary className="flex items-center gap-1.5" onClick={() => openDialog()}>
                            <Plus size={16} aria-hidden="true" />
                            {t('channel-add')}
                        </CustomButtonPrimary>
                    }
                />
            ) : (
                <ul className="flex flex-col gap-3" aria-label={t('notification-channels')}>
                    {list.map((channel) => {
                        const Icon = KIND_ICONS[channel.config.kind]
                        return (
                            <li
                                key={channel.id}
                                className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4"
                            >
                                <span className="grid size-10 flex-none place-items-center rounded-lg bg-muted text-muted-foreground">
                                    <Icon size={18} aria-hidden="true" />
                                </span>
                                <div className="flex min-w-48 flex-1 flex-col gap-1">
                                    <span className="flex flex-wrap items-center gap-2">
                                        <span className="truncate font-semibold text-foreground">{channel.name}</span>
                                        <Chip>{kindLabel(channel.config.kind)}</Chip>
                                    </span>
                                    <span className="truncate text-sm text-muted-foreground">
                                        {describeTarget(channel.config)}
                                        {' · '}
                                        {[
                                            channel.onNewEpisode && t('channel-event-new-episode'),
                                            channel.onDownloadFailed && t('channel-event-download-failed'),
                                        ]
                                            .filter(Boolean)
                                            .join(', ') || t('channel-no-events')}
                                    </span>
                                    {channel.linkBaseUrl && (
                                        <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                            <Link2 size={12} aria-hidden="true" />
                                            {channel.linkBaseUrl}
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Switcher
                                        checked={channel.enabled}
                                        onChange={(enabled) => toggle(channel, enabled)}
                                        aria-label={t('channel-enabled', { name: channel.name })}
                                    />
                                    <CustomButtonSecondary
                                        onClick={() => sendTest(channel)}
                                        disabled={testingId === channel.id}
                                        aria-label={t('channel-test-named', { name: channel.name })}
                                    >
                                        {t('channel-test')}
                                    </CustomButtonSecondary>
                                    <CustomButtonSecondary
                                        onClick={() => openDialog(channel)}
                                        aria-label={t('channel-edit-named', { name: channel.name })}
                                    >
                                        {t('edit')}
                                    </CustomButtonSecondary>
                                    <CustomButtonSecondary
                                        onClick={() => setDeleting(channel)}
                                        aria-label={t('channel-delete-named', { name: channel.name })}
                                    >
                                        {t('delete')}
                                    </CustomButtonSecondary>
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}

            {editing && (
                <ChannelDialog
                    key={editing.key}
                    open
                    onOpenChange={(open) => !open && setEditing(undefined)}
                    initial={editing.channel ? toInput(editing.channel) : newChannel('ntfy', defaultLinkBase(apiURL))}
                    editing={editing.channel !== undefined}
                    saving={create.isPending || update.isPending}
                    error={saveError}
                    onSave={save}
                />
            )}

            <ConfirmModal
                open={deleting !== undefined}
                onOpenChange={(open) => !open && setDeleting(undefined)}
                headerText={t('channel-delete-title')}
                bodyText={t('channel-delete-body', { name: deleting?.name ?? '' })}
                acceptText={t('delete')}
                rejectText={t('cancel')}
                onAccept={confirmDelete}
            />
        </div>
    )
}
