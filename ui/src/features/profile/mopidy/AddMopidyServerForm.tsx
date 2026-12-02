import { useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { CustomInput } from '@/components/CustomInput'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'

const EMPTY = { name: '', url: '', shared: true }

/** Admins add Mopidy servers; the connection can be tested first. */
export const AddMopidyServerForm = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const [server, setServer] = useState(EMPTY)
    const addServer = $api.useMutation('post', '/api/v1/mopidy/servers')
    const testServer = $api.useMutation('post', '/api/v1/mopidy/servers/test')

    const test = () =>
        testServer.mutate(
            { body: { url: server.url } },
            {
                onSuccess: (result) =>
                    result.reachable
                        ? enqueueSnackbar(t('mopidy-connection-ok', { version: result.version ?? '' }), {
                              variant: 'success',
                          })
                        : enqueueSnackbar(t('mopidy-connection-failed', { error: result.error ?? '' }), {
                              variant: 'error',
                          }),
            },
        )

    const submit = (event: FormEvent) => {
        event.preventDefault()
        addServer.mutate(
            { body: server },
            {
                onSuccess: () => {
                    enqueueSnackbar(t('mopidy-server-added'), { variant: 'success' })
                    setServer(EMPTY)
                    void queryClient.invalidateQueries({ queryKey: getKey('/api/v1/mopidy/servers') })
                },
            },
        )
    }

    return (
        <form onSubmit={submit} className="flex flex-col gap-3 max-w-md">
            <label className="flex flex-col gap-1 text-sm text-foreground" htmlFor="mopidy-server-name">
                {t('mopidy-server-name')}
                <CustomInput
                    id="mopidy-server-name"
                    value={server.name}
                    onChange={(event) => setServer({ ...server, name: event.target.value })}
                />
            </label>
            <label className="flex flex-col gap-1 text-sm text-foreground" htmlFor="mopidy-server-url">
                {t('mopidy-server-url')}
                <CustomInput
                    id="mopidy-server-url"
                    type="url"
                    placeholder="http://mopidy.local:6680"
                    value={server.url}
                    onChange={(event) => setServer({ ...server, url: event.target.value })}
                />
            </label>
            <div className="flex items-center gap-2 text-sm text-foreground">
                <CustomCheckbox
                    id="mopidy-shared"
                    value={server.shared}
                    onChange={(shared) => setServer({ ...server, shared })}
                />
                <label htmlFor="mopidy-shared">{t('mopidy-server-shared')}</label>
            </div>
            <div className="flex gap-2">
                <CustomButtonSecondary type="button" onClick={test} disabled={!server.url || testServer.isPending}>
                    {t('mopidy-test-connection')}
                </CustomButtonSecondary>
                <CustomButtonPrimary type="submit" disabled={!server.name || !server.url} loading={addServer.isPending}>
                    {t('mopidy-add-server')}
                </CustomButtonPrimary>
            </div>
        </form>
    )
}
