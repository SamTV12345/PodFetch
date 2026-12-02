import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { useAddPodcast } from '@/features/podcasts/useAddPodcast'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { getKey } from '@/lib/queryKeys'
import type { components } from '../../../schema'

export const GPodderIntegration = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const gpodder = $api.useQuery('get', '/api/v1/podcasts/available/gpodder')
    const { addByFeedUrl } = useAddPodcast()

    const addPodcast = (feedUrl: string) => {
        addByFeedUrl(feedUrl)
            .then(() =>
                // It is subscribed now, so no longer "available".
                queryClient.setQueryData<components['schemas']['GPodderAvailablePodcast'][]>(
                    getKey('/api/v1/podcasts/available/gpodder'),
                    (available) => available?.filter((d) => d.podcast !== feedUrl),
                ),
            )
            .catch(() => {
                // reported by the HTTP middleware
            })
    }

    return (
        <table className="text-left text-sm w-full overflow-y-auto text-foreground">
            <thead>
                <tr className="border-b border-border">
                    <th scope="col" className="pr-2 py-3 text-foreground">
                        #
                    </th>
                    <th scope="col" className="px-2 py-3 text-foreground">
                        {t('device')}
                    </th>
                    <th scope="col" className="px-2 py-3 text-foreground">
                        {t('podcasts')}
                    </th>
                    <th scope="col" className="px-2 py-3 text-foreground">
                        {t('actions')}
                    </th>
                </tr>
            </thead>
            <tbody className="">
                {gpodder.isLoading || !gpodder.data
                    ? placeholderKeys(5).map((key) => (
                          <tr key={key}>
                              <td className="px-2 py-4 text-foreground">
                                  <LoadingSkeletonSpan height="30px" loading={gpodder.isLoading} />
                              </td>
                              <td className="px-2 py-4  text-foreground">
                                  <LoadingSkeletonSpan height="30px" loading={gpodder.isLoading} />
                              </td>
                              <td className="px-2 py-4  text-foreground">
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
                                  <td className="px-2 py-4 text-foreground">{index + 1}</td>
                                  <td className="px-2 py-4  text-foreground">{int.device}</td>
                                  <td className="px-2 py-4  text-foreground">{int.podcast}</td>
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
