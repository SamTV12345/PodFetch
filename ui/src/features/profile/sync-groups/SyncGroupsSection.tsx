import { useTranslation } from 'react-i18next'
import { SyncGroupCard } from './SyncGroupCard'
import {
    allDevices,
    createGroup,
    dissolveGroup,
    type GroupLayout,
    mergeGroups,
    moveDevice,
    removeDevice,
    toLayout,
    WEB_DEVICE_KIND,
} from './syncGroups'
import { UnsyncedDevices } from './UnsyncedDevices'
import { useSaveSyncGroups, useSyncGroups } from './useSyncGroups'

/**
 * GPodder-style sync groups of the current user: devices in the same group
 * share their subscriptions; the web interface takes part as a device of its
 * own (its subscriptions are the user's favorites).
 */
export const SyncGroupsSection = () => {
    const { t } = useTranslation()
    const groupsQuery = useSyncGroups()
    const saveGroups = useSaveSyncGroups()

    if (!groupsQuery.data) {
        return <div className="text-sm text-muted-foreground">{t('loading')}</div>
    }

    const data = groupsQuery.data
    const layout = toLayout(data)
    const devices = allDevices(data)
    const save = (next: GroupLayout) => saveGroups.mutate(next)

    return (
        <div className="flex flex-col gap-6 text-foreground">
            <p className="text-sm text-muted-foreground">{t('gpodder-sync-groups-description')}</p>

            {data.groups.map((group, index) => (
                <SyncGroupCard
                    key={group.groupId}
                    index={index}
                    devices={group.devices}
                    allDevices={devices}
                    layout={layout}
                    disabled={saveGroups.isPending}
                    onRemoveDevice={(deviceId) => save(removeDevice(layout, deviceId))}
                    onAddDevice={(deviceId) => save(moveDevice(layout, index, deviceId))}
                    onMerge={(other) => save(mergeGroups(layout, index, other))}
                    onDissolve={() => save(dissolveGroup(layout, index))}
                />
            ))}

            <section className="flex flex-col gap-3">
                <h3 className="font-semibold">{t('gpodder-not-synchronized')}</h3>
                <UnsyncedDevices
                    devices={data.notSynchronized}
                    disabled={saveGroups.isPending}
                    onCreateGroup={(deviceIds) => save(createGroup(layout, deviceIds))}
                />
                {!devices.some((device) => device.kind !== WEB_DEVICE_KIND) && (
                    <div className="bg-background rounded-md p-4 text-sm text-muted-foreground">
                        {t('gpodder-devices-empty-state')}
                    </div>
                )}
            </section>
        </div>
    )
}
