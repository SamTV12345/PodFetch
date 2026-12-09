import { describe, expect, it } from 'vitest'
import { plainText } from './plainText'

describe('plainText', () => {
    it('keeps the text and drops the markup', () => {
        expect(plainText('<p>Hello <b>world</b></p><p>again</p>')).toBe('Hello worldagain')
    })

    it('collapses white space and decodes entities', () => {
        expect(plainText('  Fish &amp;\n\n  chips  ')).toBe('Fish & chips')
    })

    it('runs no scripts and keeps no attributes', () => {
        expect(plainText('<img src=x onerror="alert(1)">Safe<script>alert(2)</script>')).toBe('Safe')
    })

    it('is empty for missing input', () => {
        expect(plainText(null)).toBe('')
        expect(plainText(undefined)).toBe('')
        expect(plainText('')).toBe('')
    })
})
