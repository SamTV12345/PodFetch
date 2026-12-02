import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/Chip'
import { CustomSelect } from '@/components/CustomSelect'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { cn } from '@/lib/utils'
import { DeliveryRow } from './DeliveryRow'
import { STATUSES, statusTone, useRetryDelivery } from './deliveries'

const ALL = 'all'
const REFRESH_MS = 10_000

const STATUS_OPTIONS = [
    { value: ALL, translationKey: 'events-status-all' },
    ...STATUSES.map((status) => ({ value: status, translationKey: `events-status-${status}` })),
]

/** Event deliveries to the handlers (webhooks, integrations): counts per status, the list, and retries. */
export const SettingsEvents = () => {
    const { t } = useTranslation()
    const [status, setStatus] = useState<string>('dead')
    const stats = $api.useQuery('get', '/api/v1/events/stats', {}, { refetchInterval: REFRESH_MS })
    const deliveries = $api.useQuery(
        'get',
        '/api/v1/events/deliveries',
        { params: { query: { status: status === ALL ? undefined : status, limit: 200 } } },
        { refetchInterval: REFRESH_MS },
    )
    const retry = useRetryDelivery()
    const rows = deliveries.data ?? []

    return (
        <div className="flex flex-col gap-6">
            <p className="max-w-prose text-sm text-muted-foreground">{t('events-description')}</p>

            <div className="flex flex-wrap gap-3" data-testid="event-stats">
                {STATUSES.map((s) => (
                    <button
                        key={s}
                        type="button"
                        aria-pressed={status === s}
                        onClick={() => setStatus(s)}
                        className={cn(
                            'flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm',
                            status === s && 'border-foreground',
                        )}
                    >
                        <Chip tone={statusTone(s)}>{t(`events-status-${s}`)}</Chip>
                        <span className="text-foreground font-medium tabular-nums">
                            {stats.isPending ? '–' : (stats.data?.[s] ?? 0)}
                        </span>
                    </button>
                ))}
            </div>

            <div className="flex items-center gap-3">
                <label htmlFor="event-status" className="text-sm text-foreground">
                    {t('events-filter')}
                </label>
                <CustomSelect id="event-status" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
            </div>

            {deliveries.isPending ? (
                <div className="flex flex-col gap-3">
                    {placeholderKeys(3).map((key) => (
                        <LoadingSkeletonSpan key={key} height="20px" loading />
                    ))}
                </div>
            ) : rows.length === 0 ? (
                <div className="text-sm text-muted-foreground">{t('events-none')}</div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="text-left text-sm w-full" data-testid="event-deliveries">
                        <thead>
                            <tr className="border-b border-border text-foreground">
                                <th className="px-2 py-3">{t('events-occurred')}</th>
                                <th className="px-2 py-3">{t('events-type')}</th>
                                <th className="px-2 py-3">{t('events-handler')}</th>
                                <th className="px-2 py-3">{t('events-status')}</th>
                                <th className="px-2 py-3">{t('events-attempts')}</th>
                                <th className="px-2 py-3">{t('actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((delivery) => (
                                <DeliveryRow
                                    key={`${delivery.eventSeq}-${delivery.handler}`}
                                    delivery={delivery}
                                    retrying={retry.isPending}
                                    onRetry={() => retry.mutate(delivery)}
                                />
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )
}
