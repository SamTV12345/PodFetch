import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { palette, themeColors } from './theme'

/** The web UI's stylesheet, the source of the shared colors. */
const webStylesheet = readFileSync(join(__dirname, '../../ui/src/index.css'), 'utf8')

/** --color-paper-50: #fffdf8; → { paper50: '#fffdf8' } from the web UI's stylesheet. */
const webPalette = () => {
    const colors: Record<string, string> = {}
    for (const [, name, step, hex] of webStylesheet.matchAll(
        /--color-(paper|ink|night|ochre)-(\d+):\s*(#[0-9a-f]{6})/gi,
    )) {
        colors[`${name}${step}`] = hex.toLowerCase()
    }
    return colors
}

describe('theme', () => {
    it('uses the same paper, ink, night and ochre as the web UI', () => {
        const web = webPalette()
        const shared = Object.entries(palette).filter(([name]) => /^(paper|ink|night|ochre)\d+$/.test(name))

        expect(shared.length).toBeGreaterThan(0)
        for (const [name, hex] of shared) {
            expect({ name, hex }).toEqual({ name, hex: web[name] })
        }
    })

    it('defines every color in light and dark', () => {
        expect(Object.keys(themeColors.dark).sort()).toEqual(Object.keys(themeColors.light).sort())
    })

    it('keeps ochre for the primary action in both schemes', () => {
        expect(themeColors.light.primary).toBe(palette.ochre600)
        expect(themeColors.dark.primary).toBe(palette.ochre300)
    })
})
