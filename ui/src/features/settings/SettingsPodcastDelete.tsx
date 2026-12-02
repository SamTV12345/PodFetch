import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { type FC, Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { AddPodcastModal } from '@/features/podcasts/AddPodcastModal'
import { removeCachedPodcast } from '@/features/podcasts/api'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'

export const SettingsPodcastDelete: FC = () => {
    const { t } = useTranslation()
    const podcasts = $api.useQuery('get', '/api/v1/podcasts')
    const [addModalOpen, setAddModalOpen] = useState(false)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [confirmData, setConfirmData] = useState<{
        headerText: string
        bodyText: string
        acceptText: string
        rejectText: string
        onAccept: () => void
    } | null>(null)
    const queryClient = useQueryClient()
    const [selectedPodcasts, setSelectedPodcasts] = useState<components['schemas']['PodcastDto'][]>([])
    const deletePodcastMutation = $api.useMutation('delete', '/api/v1/podcasts/{id}')

    const deletePodcast = (withFiles: boolean) => {
        selectedPodcasts.forEach((p) => {
            deletePodcastMutation
                .mutateAsync({
                    body: {
                        delete_files: withFiles,
                    },
                    params: {
                        path: {
                            id: p.id,
                        },
                    },
                })
                .then(() => {
                    enqueueSnackbar(t('podcast-deleted', { name: p.name }), { variant: 'success' })
                    removeCachedPodcast(queryClient, p.id)
                })
        })
    }

    return (
        <div>
            <AddPodcastModal open={addModalOpen} onOpenChange={setAddModalOpen} />
            {confirmData && <ConfirmModal open={confirmOpen} onOpenChange={setConfirmOpen} {...confirmData} />}

            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-foreground">{t('manage-podcasts')}</h2>
                <CustomButtonPrimary className="flex items-center" onClick={() => setAddModalOpen(true)}>
                    <Plus size={16} className="mr-1" />
                    {t('add-podcast')}
                </CustomButtonPrimary>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_auto] items-center gap-6">
                {podcasts.isLoading || !podcasts.data ? (
                    <LoadingSkeletonSpan height="30px" text={''} loading={podcasts.isLoading} />
                ) : (
                    <CustomCheckbox
                        value={selectedPodcasts.length === podcasts.data.length}
                        onChange={(v) => {
                            if (v.valueOf() === true) {
                                setSelectedPodcasts(podcasts.data)
                            } else {
                                setSelectedPodcasts([])
                            }
                        }}
                    />
                )}

                <CustomButtonSecondary
                    disabled={selectedPodcasts.length === 0}
                    onClick={() => {
                        setConfirmData({
                            headerText: t('delete-podcast-with-files'),
                            onAccept: () => {
                                deletePodcast(true)
                                setConfirmOpen(false)
                            },
                            acceptText: t('delete-podcast-confirm'),
                            rejectText: t('cancel'),
                            bodyText: t('delete-podcast-with-files-body', {
                                name: [selectedPodcasts.map((a) => a.name).join(', ')],
                            }),
                        })
                        setConfirmOpen(true)
                    }}
                >
                    {t('delete-podcast-with-files')}
                </CustomButtonSecondary>

                <CustomButtonSecondary
                    disabled={selectedPodcasts.length === 0}
                    onClick={() => {
                        setConfirmData({
                            headerText: t('delete-podcast-without-files'),
                            onAccept: () => {
                                deletePodcast(false)
                                setConfirmOpen(false)
                            },
                            acceptText: t('delete-podcast-confirm'),
                            rejectText: t('cancel'),
                            bodyText: t('delete-podcast-without-files-body', {
                                name: [selectedPodcasts.map((a) => a.name).join(', ')],
                            }),
                        })
                        setConfirmOpen(true)
                    }}
                >
                    {t('delete-podcast-without-files')}
                </CustomButtonSecondary>
                <hr className="col-span-1 lg:col-span-3" />
                {podcasts.isLoading || !podcasts.data
                    ? placeholderKeys(10).map((key) => {
                          return (
                              <Fragment key={key}>
                                  <LoadingSkeletonSpan text={''} loading={podcasts.isLoading} height="30px" />
                                  <LoadingSkeletonSpan text={''} loading={podcasts.isLoading} height="30px" />
                              </Fragment>
                          )
                      })
                    : podcasts.data.map((p) => (
                          <Fragment key={p.id}>
                              <CustomCheckbox
                                  value={selectedPodcasts.includes(p)}
                                  onChange={(v) => {
                                      const isChecked = v.valueOf() as boolean

                                      if (isChecked) {
                                          if (!selectedPodcasts.includes(p)) {
                                              setSelectedPodcasts([...selectedPodcasts, p])
                                          }
                                      } else {
                                          setSelectedPodcasts(selectedPodcasts.filter((pod) => pod !== p))
                                      }
                                  }}
                              />
                              <span className="xs:col-span-2 lg:col-span-2 text-foreground">{p.name}</span>
                          </Fragment>
                      ))}
            </div>
        </div>
    )
}
