import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/Chip'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { useIsAdmin } from '@/features/auth/useCurrentUser'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import { AddMopidyServerForm } from './AddMopidyServerForm'

const Cell = ({ children }: { children: React.ReactNode }) => <td className="px-2 py-4 text-foreground">{children}</td>

/** Mopidy servers PodFetch can play on; admins manage them. */
export const MopidyIntegration = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const isAdmin = useIsAdmin()
    const servers = $api.useQuery('get', '/api/v1/mopidy/servers')
    const deleteServer = $api.useMutation('delete', '/api/v1/mopidy/servers/{id}')
    const columns = [t('mopidy-server-name'), t('mopidy-server-url'), t('mopidy-server-shared')]

    const remove = (id: string) =>
        deleteServer.mutate(
            { params: { path: { id } } },
            {
                onSuccess: () => {
                    enqueueSnackbar(t('mopidy-server-deleted'), { variant: 'success' })
                    void queryClient.invalidateQueries({ queryKey: getKey('/api/v1/mopidy/servers') })
                },
            },
        )

    // A failed request (e.g. the integration is off on the server) also shows as "none yet".
    if (!servers.isPending && !servers.data?.length) {
        return (
            <div className="flex flex-col gap-6">
                {isAdmin && <AddMopidyServerForm />}
                <div className="text-sm text-muted-foreground">{t('mopidy-no-servers')}</div>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-6 text-foreground">
            {isAdmin && <AddMopidyServerForm />}
            <table className="text-left text-sm w-full">
                <thead>
                    <tr className="border-b border-border">
                        {columns.map((column) => (
                            <th key={column} className="px-2 py-3 text-foreground">
                                {column}
                            </th>
                        ))}
                        {isAdmin && <th className="px-2 py-3 text-foreground">{t('actions')}</th>}
                    </tr>
                </thead>
                <tbody>
                    {servers.isPending
                        ? placeholderKeys(3).map((key) => (
                              <tr key={key}>
                                  {columns.map((column) => (
                                      <Cell key={column}>
                                          <LoadingSkeletonSpan height="20px" loading />
                                      </Cell>
                                  ))}
                              </tr>
                          ))
                        : (servers.data ?? []).map((server) => {
                              const shared = server.kind === 'mopidy_shared'
                              return (
                                  <tr key={server.id}>
                                      <Cell>{server.name}</Cell>
                                      <Cell>{server.url}</Cell>
                                      <Cell>
                                          <Chip tone={shared ? 'accent' : 'default'}>
                                              {t(shared ? 'mopidy-kind-shared' : 'mopidy-kind-personal')}
                                          </Chip>
                                      </Cell>
                                      {isAdmin && (
                                          <Cell>
                                              <button
                                                  type="button"
                                                  className="hover:underline disabled:opacity-50"
                                                  aria-label={`${t('delete')}: ${server.name}`}
                                                  onClick={() => remove(server.id)}
                                                  disabled={deleteServer.isPending}
                                              >
                                                  {t('delete')}
                                              </button>
                                          </Cell>
                                      )}
                                  </tr>
                              )
                          })}
                </tbody>
            </table>
        </div>
    )
}
