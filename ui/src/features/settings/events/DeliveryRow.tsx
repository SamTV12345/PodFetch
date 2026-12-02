import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/Chip'
import { canRetry, type Delivery, formatEventDate, statusTone } from './deliveries'

type DeliveryRowProps = {
    delivery: Delivery
    retrying: boolean
    onRetry: () => void
}

export const DeliveryRow = ({ delivery, retrying, onRetry }: DeliveryRowProps) => {
    const { t, i18n } = useTranslation()
    const { status } = delivery

    return (
        <tr className="border-b border-border align-top">
            <td className="px-2 py-3 text-foreground whitespace-nowrap">
                {formatEventDate(delivery.occurredAt, i18n.language)}
            </td>
            <td className="px-2 py-3 text-foreground">
                <details>
                    <summary className="cursor-pointer">
                        {delivery.eventType} <span className="text-muted-foreground">v{delivery.eventVersion}</span>
                    </summary>
                    <pre className="mt-2 max-w-md overflow-x-auto rounded-sm p-2 text-xs bg-accent">
                        {JSON.stringify(delivery.payload, null, 2)}
                    </pre>
                </details>
            </td>
            <td className="px-2 py-3 text-foreground">{delivery.handler}</td>
            <td className="px-2 py-3">
                <Chip tone={statusTone(status)}>{t(`events-status-${status}`)}</Chip>
                {delivery.lastError && (
                    <div className="mt-1 max-w-xs text-xs text-muted-foreground break-words">{delivery.lastError}</div>
                )}
                {status === 'failed' && (
                    <div className="mt-1 text-xs text-muted-foreground">
                        {t('events-next-attempt', { time: formatEventDate(delivery.nextAttemptAt, i18n.language) })}
                    </div>
                )}
            </td>
            <td className="px-2 py-3 text-foreground tabular-nums">{delivery.attempts}</td>
            <td className="px-2 py-3">
                {canRetry(status) && (
                    <button
                        type="button"
                        className="text-foreground hover:underline disabled:opacity-50"
                        onClick={onRetry}
                        disabled={retrying}
                    >
                        {t('events-retry')}
                    </button>
                )}
            </td>
        </tr>
    )
}
