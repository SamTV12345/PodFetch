import { describe, expect, it } from 'vitest'
import { sanitizedHtml } from './sanitize'

describe('sanitizedHtml', () => {
    it('keeps basic formatting and opens links safely in a new tab', () => {
        expect(sanitizedHtml('<b>Bold</b> <a href="https://example.com">site</a>').__html).toBe(
            '<b>Bold</b> <a href="https://example.com" target="_blank" rel="noopener noreferrer">site</a>',
        )
    })

    it('drops scripts, handlers and other tags', () => {
        expect(sanitizedHtml('<img src=x onerror="alert(1)"><script>alert(1)</script><abbr>x</abbr>').__html).toBe('x')
    })
})
