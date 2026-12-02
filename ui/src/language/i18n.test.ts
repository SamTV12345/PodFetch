import { describe, expect, it } from 'vitest'
import i18n, { i18nReady } from './i18n'

describe('i18n', () => {
    it('inserts values as they are, React escapes them when rendering', async () => {
        await i18nReady
        expect(i18n.t('playing-from', { name: 'Fest & Flauschig' })).toBe('Playing from Fest & Flauschig')
    })
})
