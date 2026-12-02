import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { client } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../../schema'

export type Delivery = components['schemas']['EventDeliveryDto']
export type DeliveryStatus = 'pending' | 'processing' | 'done' | 'failed' | 'dead'

export const STATUSES: DeliveryStatus[] = ['dead', 'failed', 'pending', 'processing', 'done']

/** Statuses that need attention stand out. */
export const statusTone = (status: string) => (status === 'dead' || status === 'failed' ? 'accent' : 'default')

export const canRetry = (status: string) => status === 'failed' || status === 'dead'

export const formatEventDate = (iso: string, locale: string) =>
    new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium' })

export const useRetryDelivery = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ eventSeq, handler }: Pick<Delivery, 'eventSeq' | 'handler'>) =>
            client.POST('/api/v1/events/deliveries/{event_seq}/{handler}/retry', {
                params: { path: { event_seq: eventSeq, handler } },
            }),
        onSuccess: async () => {
            enqueueSnackbar(t('events-retry-queued'), { variant: 'success' })
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: getKey('/api/v1/events/deliveries') }),
                queryClient.invalidateQueries({ queryKey: getKey('/api/v1/events/stats') }),
            ])
        },
    })
}
