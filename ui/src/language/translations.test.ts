import { describe, expect, it } from 'vitest'
import da from './json/da.json'
import de from './json/de.json'
import en from './json/en.json'
import es from './json/es.json'
import fr from './json/fr.json'
import pl from './json/pl.json'
import zh from './json/zh.json'

const PLURAL = /_(zero|one|two|few|many|other)$/
const languages: Record<string, Record<string, string>> = { da, de, es, fr, pl, zh }

/** A key without its plural suffix: `minutes-left_one` → `minutes-left`. */
const baseKey = (key: string) => key.replace(PLURAL, '')

/** Plural keys grouped by their base key, with the forms that exist. */
const pluralFamilies = (translations: Record<string, string>) => {
    const families = new Map<string, Set<string>>()
    for (const key of Object.keys(translations)) {
        const form = PLURAL.exec(key)?.[1]
        if (form) {
            const family = families.get(baseKey(key)) ?? new Set<string>()
            family.add(form)
            families.set(baseKey(key), family)
        }
    }
    return families
}

describe.each(Object.entries(languages))('%s translations', (language, translations) => {
    it('have every key the English ones have', () => {
        const present = new Set(Object.keys(translations).map(baseKey))
        const missing = [...new Set(Object.keys(en).map(baseKey))].filter((key) => !present.has(key))
        expect(missing).toEqual([])
    })

    it('have every plural form the language needs', () => {
        const needed = new Intl.PluralRules(language).resolvedOptions().pluralCategories
        const incomplete = [...pluralFamilies(translations)]
            .filter(([, forms]) => needed.some((form) => !forms.has(form)))
            .map(([key]) => key)
        expect(incomplete).toEqual([])
    })
})
