// Fails when the JavaScript the browser loads before the first page grows past
// the budget. That is the entry script plus every chunk index.html preloads;
// pages and rarely used code load later and do not count.
//
// Usage: node scripts/check-bundle-size.mjs [distDir]
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 320

const dist = process.argv[2] ?? 'dist'
const html = readFileSync(path.join(dist, 'index.html'), 'utf8')
const scripts = [...html.matchAll(/(?:src|href)="[^"]*\/(assets\/[^"]+\.js)"/g)].map((match) => match[1])

const sizes = scripts.map((file) => ({ file, gzip: gzipSync(readFileSync(path.join(dist, file))).length }))
const totalKb = sizes.reduce((sum, { gzip }) => sum + gzip, 0) / 1024

for (const { file, gzip } of sizes.sort((a, b) => b.gzip - a.gzip).slice(0, 8)) {
    console.log(`${(gzip / 1024).toFixed(1).padStart(7)} kB  ${file}`)
}
console.log(`Initial JavaScript: ${totalKb.toFixed(1)} kB gzip (budget ${BUDGET_KB} kB)`)

if (totalKb > BUDGET_KB) {
    console.error('Over budget: load the new code lazily, or raise BUDGET_KB on purpose.')
    process.exit(1)
}
