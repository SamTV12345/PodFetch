import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

// Expo Router turns every file in app/ into a route (only +api and +html are skipped),
// so a test there would be bundled into the app. Screen tests live in __tests__/app/.
it('keeps tests out of the app/ route directory', () => {
    const appDir = join(__dirname, '..', '..', 'app')
    const filesIn = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
            entry.isDirectory() ? filesIn(join(dir, entry.name)) : [join(dir, entry.name)],
        )

    const tests = filesIn(appDir)
        .filter((path) => /\.(test|spec)\.[jt]sx?$/.test(path))
        .map((path) => relative(appDir, path))

    expect(tests).toEqual([])
})
