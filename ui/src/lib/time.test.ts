import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/language/i18n'
import { formatTime } from './time'

const now = Date.parse('2026-06-15T12:00:00Z')

afterEach(async () => {
    await i18n.changeLanguage('en')
})

describe('formatTime', () => {
    it('names the distance in the largest fitting unit', () => {
        expect(formatTime('2026-06-12T12:00:00Z', now)).toBe('3 days ago')
        expect(formatTime('2026-06-14T12:00:00Z', now)).toBe('yesterday')
        expect(formatTime('2026-06-15T11:30:00Z', now)).toBe('30 minutes ago')
        expect(formatTime('2026-06-15T12:00:00Z', now)).toBe('now')
        expect(formatTime('2025-06-01T12:00:00Z', now)).toBe('last year')
        expect(formatTime('2026-06-15T14:00:00Z', now)).toBe('in 2 hours')
    })

    it('follows the UI language', async () => {
        await i18n.changeLanguage('de')
        expect(formatTime('2026-06-12T12:00:00Z', now)).toBe('vor 3 Tagen')
    })

    it('is empty for missing or invalid dates', () => {
        expect(formatTime(undefined)).toBe('')
        expect(formatTime('not a date')).toBe('')
    })
})
