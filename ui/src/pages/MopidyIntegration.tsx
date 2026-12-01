import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getKey } from '../api/queryKeys'
import { Chip } from '../components/Chip'
import { CustomButtonPrimary } from '../components/CustomButtonPrimary'
import { CustomInput } from '../components/CustomInput'
import { LoadingSkeletonSpan } from '../components/ui/LoadingSkeletonSpan'
import { ADMIN_ROLE } from '../models/constants'
import { $api } from '../utils/http'
import { placeholderKeys } from '../utils/placeholderKeys'
import { useSnackbar } from '../utils/toast'

export const MopidyIntegration = () => {
    const { t } = useTranslation()
    const { enqueueSnackbar } = useSnackbar()
    const queryClient = useQueryClient()

    const [name, setName] = useState('')
    const [url, setUrl] = useState('')
    const [shared, setShared] = useState(true)

    const me = $api.useQuery('get', '/api/v1/users/{username}', {
        params: { path: { username: 'me' } },
    })
    const isAdmin = me.data?.role === ADMIN_ROLE

    const serversQuery = $api.useQuery('get', '/api/v1/mopidy/servers')
    const addServer = $api.useMutation('post', '/api/v1/mopidy/servers')
    const testServer = $api.useMutation('post', '/api/v1/mopidy/servers/test')
    const deleteServer = $api.useMutation('delete', '/api/v1/mopidy/servers/{id}')

    const invalidate = () => queryClient.invalidateQueries({ queryKey: getKey('/api/v1/mopidy/servers') })

    const onTest = async () => {
        try {
            const result = await testServer.mutateAsync({ body: { url } })
            if (result.reachable) {
                enqueueSnackbar(t('mopidy-connection-ok', { version: result.version ?? '' }), { variant: 'success' })
            } else {
                enqueueSnackbar(t('mopidy-connection-failed', { error: result.error ?? '' }), { variant: 'error' })
            }
        } catch {
            // error already surfaced by middleware
        }
    }

    const onAdd = async () => {
        try {
            await addServer.mutateAsync({ body: { name, url, shared } })
            enqueueSnackbar(t('mopidy-server-added'), { variant: 'success' })
            setName('')
            setUrl('')
            invalidate()
        } catch {
            // error already surfaced by middleware
        }
    }

    const onDelete = async (id: string) => {
        try {
            await deleteServer.mutateAsync({ params: { path: { id } } })
            enqueueSnackbar(t('mopidy-server-deleted'), { variant: 'success' })
            invalidate()
        } catch {
            // error already surfaced by middleware
        }
    }

    const servers = serversQuery.data ?? []

    return (
        <div className="flex flex-col gap-6 ui-text">
            {isAdmin && (
                <div className="flex flex-col gap-3 max-w-md">
                    <label className="flex flex-col gap-1 text-sm ui-text" htmlFor="mopidy-server-name">
                        {t('mopidy-server-name')}
                        <CustomInput id="mopidy-server-name" value={name} onChange={(e) => setName(e.target.value)} />
                    </label>
                    <label className="flex flex-col gap-1 text-sm ui-text" htmlFor="mopidy-server-url">
                        {t('mopidy-server-url')}
                        <CustomInput
                            id="mopidy-server-url"
                            placeholder="http://mopidy.local:6680"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                        />
                    </label>
                    <label className="flex items-center gap-2 text-sm ui-text">
                        <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
                        {t('mopidy-server-shared')}
                    </label>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            className="ui-bg-surface hover:bg-(--surface-hover) px-3 py-2 rounded-md text-sm ui-text"
                            onClick={onTest}
                            disabled={!url || testServer.isPending}
                        >
                            {t('mopidy-test-connection')}
                        </button>
                        <CustomButtonPrimary onClick={onAdd} disabled={!name || !url} loading={addServer.isPending}>
                            {t('mopidy-add-server')}
                        </CustomButtonPrimary>
                    </div>
                </div>
            )}

            {serversQuery.isLoading ? (
                <table className="text-left text-sm w-full">
                    <thead>
                        <tr className="border-b ui-border">
                            <th className="px-2 py-3 ui-text">{t('mopidy-server-name')}</th>
                            <th className="px-2 py-3 ui-text">{t('mopidy-server-url')}</th>
                            <th className="px-2 py-3 ui-text">{t('mopidy-server-shared')}</th>
                            {isAdmin && <th className="px-2 py-3 ui-text">{t('actions')}</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {placeholderKeys(3).map((key) => (
                            <tr key={key}>
                                <td className="px-2 py-4 ui-text">
                                    <LoadingSkeletonSpan height="20px" loading />
                                </td>
                                <td className="px-2 py-4 ui-text">
                                    <LoadingSkeletonSpan height="20px" loading />
                                </td>
                                <td className="px-2 py-4 ui-text">
                                    <LoadingSkeletonSpan height="20px" loading />
                                </td>
                                {isAdmin && (
                                    <td className="px-2 py-4">
                                        <LoadingSkeletonSpan height="20px" loading width="60px" />
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : servers.length === 0 ? (
                <div className="text-sm ui-text-muted">{t('mopidy-no-servers')}</div>
            ) : (
                <table className="text-left text-sm w-full">
                    <thead>
                        <tr className="border-b ui-border">
                            <th className="px-2 py-3 ui-text">{t('mopidy-server-name')}</th>
                            <th className="px-2 py-3 ui-text">{t('mopidy-server-url')}</th>
                            <th className="px-2 py-3 ui-text">{t('mopidy-server-shared')}</th>
                            {isAdmin && <th className="px-2 py-3 ui-text">{t('actions')}</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {servers.map((server) => (
                            <tr key={server.id}>
                                <td className="px-2 py-4 ui-text">{server.name}</td>
                                <td className="px-2 py-4 ui-text">{server.url}</td>
                                <td className="px-2 py-4">
                                    <Chip index={server.kind === 'mopidy_shared' ? 0 : 4}>
                                        {server.kind === 'mopidy_shared'
                                            ? t('mopidy-kind-shared')
                                            : t('mopidy-kind-personal')}
                                    </Chip>
                                </td>
                                {isAdmin && (
                                    <td className="px-2 py-4">
                                        <button
                                            type="button"
                                            className="ui-text-accent hover:underline disabled:opacity-50"
                                            onClick={() => onDelete(server.id)}
                                            disabled={deleteServer.isPending}
                                        >
                                            {t('delete')}
                                        </button>
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    )
}
