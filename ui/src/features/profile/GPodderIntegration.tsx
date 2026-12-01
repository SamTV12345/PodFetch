import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { handleAddPodcast } from '@/features/podcasts/addPodcastFeedback'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import type { components } from '../../../schema'

export const GPodderIntegration = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const gpodder = $api.useQuery('get', '/api/v1/podcasts/available/gpodder')
    const addPodcastMutation = $api.useMutation('post', '/api/v1/podcasts/feed')

    const addPodcast = (feedUrl: string) => {
        queryClient.setQueryData(
            ['get', '/api/v1/podcasts/available/gpodder'],
            (oldData?: components['schemas']['GPodderAvailablePodcast'][]) => {
                return oldData?.filter((d) => d.podcast !== feedUrl)
            },
        )
        addPodcastMutation
            .mutateAsync({
                body: {
                    rssFeedUrl: feedUrl,
                },
            })
            .then((v) => {
                handleAddPodcast(200, v.name, t)
            })
    }

    return (
        <table className="text-left text-sm w-full overflow-y-auto ui-text">
            <thead>
                <tr className="border-b ui-border">
                    <th scope="col" className="pr-2 py-3 ui-text">
                        #
                    </th>
                    <th scope="col" className="px-2 py-3 ui-text">
                        {t('device')}
                    </th>
                    <th scope="col" className="px-2 py-3 ui-text">
                        {t('podcasts')}
                    </th>
                    <th scope="col" className="px-2 py-3 ui-text">
                        {t('actions')}
                    </th>
                </tr>
            </thead>
            <tbody className="">
                {gpodder.isLoading || !gpodder.data
                    ? placeholderKeys(5).map((key) => (
                          <tr key={key}>
                              <td className="px-2 py-4 ui-text">
                                  <LoadingSkeletonSpan height="30px" loading={gpodder.isLoading} />
                              </td>
                              <td className="px-2 py-4  ui-text">
                                  <LoadingSkeletonSpan height="30px" loading={gpodder.isLoading} />
                              </td>
                              <td className="px-2 py-4  ui-text">
                                  <LoadingSkeletonSpan height="30px" loading={gpodder.isLoading} />
                              </td>
                              <td>
                                  <CustomButtonPrimary>
                                      <LoadingSkeletonSpan height="30px" loading={gpodder.isLoading} width="100px" />
                                  </CustomButtonPrimary>
                              </td>
                          </tr>
                      ))
                    : gpodder.data.map((int, index) => {
                          return (
                              <tr key={`${int.device}-${int.podcast}`}>
                                  <td className="px-2 py-4 ui-text">{index + 1}</td>
                                  <td className="px-2 py-4  ui-text">{int.device}</td>
                                  <td className="px-2 py-4  ui-text">{int.podcast}</td>
                                  <td>
                                      <CustomButtonPrimary onClick={() => addPodcast(int.podcast)}>
                                          {t('add')}
                                      </CustomButtonPrimary>
                                  </td>
                              </tr>
                          )
                      })}
            </tbody>
        </table>
    )
}
