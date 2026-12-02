import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { AddPodcastModal } from '@/features/podcasts/AddPodcastModal'
import { type PodcastDto, removeCachedPodcast } from '@/features/podcasts/api'
import { $api, client } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { enqueueSnackbar } from '@/lib/toast'

type Deletion = 'with-files' | 'without-files'

const useDeletePodcasts = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ podcasts, withFiles }: { podcasts: PodcastDto[]; withFiles: boolean }) =>
            // One request per podcast; each one that succeeds leaves the lists right away.
            Promise.allSettled(
                podcasts.map(async (podcast) => {
                    await client.DELETE('/api/v1/podcasts/{id}', {
                        params: { path: { id: podcast.id } },
                        body: { delete_files: withFiles },
                    })
                    removeCachedPodcast(queryClient, podcast.id)
                    enqueueSnackbar(t('podcast-deleted', { name: podcast.name }), { variant: 'success' })
                }),
            ),
    })
}

export const SettingsPodcastDelete = () => {
    const { t } = useTranslation()
    const podcasts = $api.useQuery('get', '/api/v1/podcasts')
    const deletePodcasts = useDeletePodcasts()
    const [addModalOpen, setAddModalOpen] = useState(false)
    const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set())
    const [pending, setPending] = useState<Deletion>()

    const all = podcasts.data ?? []
    // Ids, not objects: a refetch replaces the objects but keeps the selection.
    const selected = all.filter((podcast) => selectedIds.has(podcast.id))
    const toggle = (id: string, checked: boolean) => {
        const next = new Set(selectedIds)
        if (checked) next.add(id)
        else next.delete(id)
        setSelectedIds(next)
    }
    const names = selected.map((podcast) => podcast.name).join(', ')

    const confirm = () => {
        if (!pending) return
        deletePodcasts.mutate({ podcasts: selected, withFiles: pending === 'with-files' })
        setSelectedIds(new Set())
        setPending(undefined)
    }

    return (
        <div>
            <AddPodcastModal open={addModalOpen} onOpenChange={setAddModalOpen} />
            <ConfirmModal
                open={pending !== undefined}
                onOpenChange={(open) => !open && setPending(undefined)}
                headerText={t(pending === 'with-files' ? 'delete-podcast-with-files' : 'delete-podcast-without-files')}
                bodyText={t(
                    pending === 'with-files' ? 'delete-podcast-with-files-body' : 'delete-podcast-without-files-body',
                    { name: names },
                )}
                acceptText={t('delete-podcast-confirm')}
                rejectText={t('cancel')}
                onAccept={confirm}
            />

            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-foreground">{t('manage-podcasts')}</h2>
                <CustomButtonPrimary className="flex items-center" onClick={() => setAddModalOpen(true)}>
                    <Plus size={16} className="mr-1" aria-hidden="true" />
                    {t('add-podcast')}
                </CustomButtonPrimary>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_auto] items-center gap-6">
                {podcasts.isPending ? (
                    <LoadingSkeletonSpan height="30px" text="" loading />
                ) : (
                    <CustomCheckbox
                        aria-label={t('all')}
                        value={all.length > 0 && selected.length === all.length}
                        onChange={(checked) => setSelectedIds(new Set(checked ? all.map((podcast) => podcast.id) : []))}
                    />
                )}
                <CustomButtonSecondary disabled={selected.length === 0} onClick={() => setPending('with-files')}>
                    {t('delete-podcast-with-files')}
                </CustomButtonSecondary>
                <CustomButtonSecondary disabled={selected.length === 0} onClick={() => setPending('without-files')}>
                    {t('delete-podcast-without-files')}
                </CustomButtonSecondary>
                <hr className="col-span-1 lg:col-span-3" />

                {podcasts.isPending
                    ? placeholderKeys(10).map((key) => <LoadingSkeletonSpan key={key} text="" loading height="30px" />)
                    : all.map((podcast) => (
                          <Fragment key={podcast.id}>
                              <CustomCheckbox
                                  id={`delete-${podcast.id}`}
                                  value={selectedIds.has(podcast.id)}
                                  onChange={(checked) => toggle(podcast.id, checked)}
                              />
                              <label
                                  htmlFor={`delete-${podcast.id}`}
                                  className="xs:col-span-2 lg:col-span-2 text-foreground"
                              >
                                  {podcast.name}
                              </label>
                          </Fragment>
                      ))}
            </div>
        </div>
    )
}
