import type { TFunction } from 'i18next'
import type { components } from '../../../../schema'

export type GPodderDevice = components['schemas']['GPodderDeviceResponse']
export type SyncGroups = components['schemas']['GPodderSyncGroupsResponse']
/** The configuration the API takes: one list of device ids per group. */
export type GroupLayout = string[][]

export const WEB_DEVICE_KIND = 'webview'

export const toLayout = (groups: SyncGroups): GroupLayout =>
    groups.groups.map((group) => group.devices.map((device) => device.deviceId))

export const allDevices = (groups: SyncGroups) => [
    ...groups.groups.flatMap((group) => group.devices),
    ...groups.notSynchronized,
]

/** The web interface takes part as a device of its own; it has no name of its own. */
export const deviceName = (device: GPodderDevice, t: TFunction) =>
    device.kind === WEB_DEVICE_KIND ? t('gpodder-web-device') : device.name

const withoutDevice = (layout: GroupLayout, deviceId: string) =>
    layout.map((group) => group.filter((id) => id !== deviceId))

export const removeDevice = (layout: GroupLayout, deviceId: string) => withoutDevice(layout, deviceId)

/** Moves a device into a group, taking it out of the group it was in. */
export const moveDevice = (layout: GroupLayout, groupIndex: number, deviceId: string) =>
    withoutDevice(layout, deviceId).map((group, index) => (index === groupIndex ? [...group, deviceId] : group))

/** Moves every device of `otherIndex` into `groupIndex`. */
export const mergeGroups = (layout: GroupLayout, groupIndex: number, otherIndex: number) =>
    layout
        .map((group, index) => (index === groupIndex ? [...group, ...(layout[otherIndex] ?? [])] : group))
        .filter((_, index) => index !== otherIndex)

export const dissolveGroup = (layout: GroupLayout, groupIndex: number) =>
    layout.filter((_, index) => index !== groupIndex)

export const createGroup = (layout: GroupLayout, deviceIds: string[]) => [...layout, deviceIds]
