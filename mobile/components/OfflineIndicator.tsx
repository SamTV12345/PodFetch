import React from 'react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/ui/Feedback'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useSync } from '@/hooks/useSync'

interface OfflineIndicatorProps {
    showSyncButton?: boolean
}

/**
 * Zeigt den Offline-Status und Sync-Informationen an
 */
export function OfflineIndicator({ showSyncButton = true }: OfflineIndicatorProps) {
    const { t } = useTranslation()
    const { isOnline } = useNetworkStatus()
    const { pendingCount, isSyncing, syncAll } = useSync()

    // Wenn online und nichts zu synchronisieren, zeige nichts
    if (isOnline && pendingCount === 0) {
        return null
    }

    // Online with pending items: the sync notice of the screen covers it unless asked to sync here.
    if (isOnline && !showSyncButton) {
        return null
    }

    const pending =
        pendingCount > 0
            ? t('sync-pending-items', {
                  count: pendingCount,
                  itemLabel: pendingCount === 1 ? t('sync-item-singular') : t('sync-item-plural'),
              })
            : undefined

    return (
        <Notice
            tone={isOnline ? 'success' : 'warning'}
            icon={isOnline ? (isSyncing ? 'sync' : 'cloud-outline') : 'cloud-offline-outline'}
            title={isOnline ? t('online') : t('offline')}
            message={pending ?? t('offline-sync-hint')}
            onPress={showSyncButton && isOnline && pendingCount > 0 && !isSyncing ? syncAll : undefined}
        />
    )
}
