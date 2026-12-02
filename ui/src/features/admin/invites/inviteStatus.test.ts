import { describe, expect, it } from 'vitest'
import { type Invite, inviteStatus, matchesFilter } from './inviteStatus'

const now = Date.parse('2026-06-01T12:00:00Z')
const invite = (overrides: Partial<Invite>): Invite => ({
    id: 'i1',
    role: 'user',
    explicitConsent: false,
    createdAt: '2026-05-01T00:00:00Z',
    expiresAt: '2026-07-01T00:00:00Z',
    ...overrides,
})

describe('inviteStatus', () => {
    it('is accepted once accepted, even after it expired', () => {
        expect(
            inviteStatus(invite({ acceptedAt: '2026-05-02T00:00:00Z', expiresAt: '2026-05-03T00:00:00Z' }), now),
        ).toBe('accepted')
    })

    it('is pending until it expires, whether acceptedAt is null or missing', () => {
        expect(inviteStatus(invite({ acceptedAt: null }), now)).toBe('pending')
        expect(inviteStatus(invite({}), now)).toBe('pending')
        expect(inviteStatus(invite({ expiresAt: '2026-05-31T00:00:00Z' }), now)).toBe('expired')
    })

    it('filters by status, or not at all', () => {
        expect(matchesFilter(invite({}), 'all', now)).toBe(true)
        expect(matchesFilter(invite({}), 'pending', now)).toBe(true)
        expect(matchesFilter(invite({}), 'accepted', now)).toBe(false)
    })
})
