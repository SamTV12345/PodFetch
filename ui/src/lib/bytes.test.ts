import { describe, expect, it } from 'vitest'
import { formatBytes } from './bytes'

describe('formatBytes', () => {
    it('picks the largest unit that fits, and never goes below MB', () => {
        expect(formatBytes(2.5e12)).toBe('2.50 TB')
        expect(formatBytes(1e9)).toBe('1.00 GB')
        expect(formatBytes(3.4e6)).toBe('3.40 MB')
        expect(formatBytes(1200)).toBe('0.00 MB')
    })
})
