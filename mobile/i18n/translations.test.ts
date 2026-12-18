import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import de from './de.json'
import en from './en.json'

/** Keys built at runtime, which the scan below can't see. */
const DYNAMIC_KEYS = [
    'greeting-morning',
    'greeting-afternoon',
    'greeting-evening',
    'greeting-morning-plain',
    'greeting-afternoon-plain',
    'greeting-evening-plain',
    // utils/cast.ts deviceKindKey
    'cast-kind-shared',
    'cast-kind-personal',
    'cast-kind-mopidy',
    // utils/podcastSettings.ts DOWNLOAD_QUALITIES
    'download-quality-audio',
    'download-quality-video-720',
    'download-quality-video-1080',
    'download-quality-video-2160',
]

const SOURCE_DIRS = ['app', 'components', 'hooks'].map((dir) => join(__dirname, '..', dir))

const filesIn = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? filesIn(join(dir, entry.name)) : [join(dir, entry.name)],
    )

/** The app's source, without the tests. */
const sources = SOURCE_DIRS.flatMap(filesIn)
    .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
    .map((path) => readFileSync(path, 'utf8'))

/** Every literal key passed to t(), including both sides of t(cond ? 'a' : 'b'). */
const usedKeys = () => {
    const keys = new Set(DYNAMIC_KEYS)
    for (const source of sources) {
        for (const call of source.matchAll(/\bt\(([^()]*?)[,)]/g)) {
            for (const literal of call[1].matchAll(/'([a-z0-9-]+)'/g)) keys.add(literal[1])
        }
    }
    return [...keys]
}

/** "minutes-left_one" and "minutes-left_other" both count as "minutes-left". */
const has = (translations: Record<string, string>, key: string) =>
    key in translations || `${key}_one` in translations || `${key}_other` in translations

describe('translations', () => {
    it('German and English have the same keys', () => {
        expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort())
    })

    it.each([
        ['en', en],
        ['de', de],
    ])('%s has every key the app uses', (_, translations) => {
        const missing = usedKeys().filter((key) => !has(translations, key))
        expect(missing).toEqual([])
    })

    it('keeps the placeholders of a text in both languages', () => {
        const placeholders = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort()
        const mismatched = Object.keys(en).filter(
            (key) =>
                JSON.stringify(placeholders(en[key as keyof typeof en])) !==
                JSON.stringify(placeholders(de[key as keyof typeof de] ?? '')),
        )
        expect(mismatched).toEqual([])
    })
})
