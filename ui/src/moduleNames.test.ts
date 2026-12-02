import { describe, expect, it } from 'vitest'

// Only the paths are used; nothing is loaded.
const modules = Object.keys(import.meta.glob(['/src/**/*.{ts,tsx,js,jsx}', '/e2e/**/*.{ts,mjs}']))

describe('module names', () => {
    // Imports leave out the extension, and macOS and Windows ignore case:
    // there `./login` and `./Login` (login.ts next to Login.tsx) are one file.
    it('differ in more than case and extension', () => {
        const seen = new Map<string, string>()
        const clashes: string[] = []
        for (const file of modules) {
            const name = file.replace(/\.[^./]+$/, '')
            const other = seen.get(name.toLowerCase())
            if (other !== undefined && other !== name) clashes.push(`${other} / ${name}`)
            seen.set(name.toLowerCase(), name)
        }
        expect(modules.length).toBeGreaterThan(100)
        expect(clashes).toEqual([])
    })
})
