import { describe, expect, it } from 'vitest'
import { createGroup, dissolveGroup, mergeGroups, moveDevice, removeDevice } from './syncGroups'

const layout = [
    ['phone', 'web'],
    ['laptop', 'tablet'],
]

describe('sync group layout', () => {
    it('removes a device from its group', () => {
        expect(removeDevice(layout, 'web')).toEqual([['phone'], ['laptop', 'tablet']])
    })

    it('moves a device from one group into another', () => {
        expect(moveDevice(layout, 0, 'tablet')).toEqual([['phone', 'web', 'tablet'], ['laptop']])
    })

    it('adds an unsynchronized device to a group', () => {
        expect(moveDevice(layout, 1, 'server')).toEqual([
            ['phone', 'web'],
            ['laptop', 'tablet', 'server'],
        ])
    })

    it('merges a group into another, in either direction', () => {
        expect(mergeGroups(layout, 0, 1)).toEqual([['phone', 'web', 'laptop', 'tablet']])
        expect(mergeGroups(layout, 1, 0)).toEqual([['laptop', 'tablet', 'phone', 'web']])
    })

    it('dissolves and creates groups', () => {
        expect(dissolveGroup(layout, 0)).toEqual([['laptop', 'tablet']])
        expect(createGroup(layout, ['server', 'watch'])).toHaveLength(3)
    })

    it('leaves the original layout untouched', () => {
        moveDevice(layout, 0, 'tablet')
        mergeGroups(layout, 0, 1)
        expect(layout).toEqual([
            ['phone', 'web'],
            ['laptop', 'tablet'],
        ])
    })
})
