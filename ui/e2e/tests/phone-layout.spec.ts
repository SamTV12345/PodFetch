import { expect, type Page, test } from '@playwright/test'
import { playEpisode, readSeed } from '../helpers'

const seed = readSeed()

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

/**
 * Elements that end right of the screen, ignoring those inside a container
 * that scrolls sideways on purpose (e.g. the latest episodes strip). The
 * page column itself scrolls up and down and does not count.
 */
const cutOff = (page: Page) =>
    page.evaluate(() => {
        const width = document.documentElement.clientWidth
        const scrollsSideways = (element: Element) => {
            for (let parent = element.parentElement; parent; parent = parent.parentElement) {
                const overflowX = getComputedStyle(parent).overflowX
                const sideways =
                    parent.scrollWidth > parent.clientWidth && parent.scrollHeight <= parent.clientHeight + 1
                if ((overflowX === 'auto' || overflowX === 'scroll') && sideways) {
                    return true
                }
            }
            return false
        }
        return [...document.querySelectorAll('body *')]
            .filter((element) => {
                const box = element.getBoundingClientRect()
                return box.width > 0 && box.right > width + 1 && !scrollsSideways(element)
            })
            .map((element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)}`)
    })

for (const [name, path] of [
    ['home', '/ui/home'],
    ['subscriptions', '/ui/podcasts'],
    ['podcast', `/ui/podcasts/${seed.podcastId}/episodes`],
    ['statistics', '/ui/stats'],
    ['inbox', '/ui/inbox'],
] as const) {
    test(`the ${name} page fits on a phone`, async ({ page }) => {
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        expect(await cutOff(page)).toEqual([])
    })
}

test('a long sideways strip does not make the page wider than the phone', async ({ page }) => {
    // Like the latest episodes strip with many episodes: it scrolls sideways
    // and must not widen the page column around it.
    await page.goto('/ui/home')
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toBeVisible()
    await heading.evaluate((h1) => {
        const strip = document.createElement('div')
        strip.style.overflowX = 'auto'
        strip.innerHTML = '<div style="width: 2000px; height: 10px"></div>'
        h1.after(strip)
    })
    const box = await heading.boundingBox()
    expect(box?.width ?? 0).toBeLessThanOrEqual(390)
    expect(await cutOff(page)).toEqual([])
})

test('the player fits on a phone', async ({ page }) => {
    await page.goto(`/ui/podcasts/${seed.podcastId}/episodes`)
    await playEpisode(page, 'Smoke Episode 1')
    // On a phone the mini player above the tab bar opens the full player.
    await page.getByRole('button', { name: 'Open player' }).first().click()
    await expect(page.getByRole('button', { name: 'Sleep timer' }).last()).toBeVisible()
    expect(await cutOff(page)).toEqual([])
})
