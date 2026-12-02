import { expect, test } from '@playwright/test'
import { audioCurrentTime, FEED_BASE, openDetailedPlayer, playEpisode, readSeed } from '../helpers'

const seed = readSeed()
const detailPage = `/ui/podcasts/${seed.podcastId}/episodes`

test('podcasts page lists the fixture podcast and opens its detail view', async ({ page }) => {
    await page.goto('/ui/podcasts')

    const card = page.getByText('Transcript E2E Podcast', { exact: true })
    await expect(card).toBeVisible()
    await card.click()

    await expect(page).toHaveURL(new RegExp(`/ui/podcasts/${seed.podcastId}/episodes`))
    await expect(page.getByText('Smoke Episode 1', { exact: true })).toBeVisible()
    await expect(page.getByText('Plain Episode 2', { exact: true })).toBeVisible()
})

test('a podcast can be added through the rss feed dialog', async ({ page }) => {
    await page.goto('/ui/podcasts')

    await page.getByRole('button', { name: 'Add new' }).click()
    await page.getByText('RSS feed URL', { exact: true }).click()
    await page.getByPlaceholder('RSS feed URL').fill(`${FEED_BASE}/feed2.xml`)
    await page.getByRole('button', { name: 'Add', exact: true }).click()

    // Fresh navigation re-fetches the podcast list from the server.
    await expect(async () => {
        await page.goto('/ui/podcasts')
        await expect(page.getByText('Second Fixture Podcast', { exact: true })).toBeVisible({
            timeout: 2_000,
        })
    }).toPass({ timeout: 30_000 })
})

test('a podcast can be deleted from the manage-podcasts settings', async ({ page }) => {
    await page.goto('/ui/settings/podcasts')

    await page.getByRole('checkbox', { name: 'Second Fixture Podcast' }).click()

    await page.getByRole('button', { name: 'Delete podcast only' }).click()
    await page.getByRole('button', { name: 'Delete podcast', exact: true }).click()

    await expect(page.getByRole('checkbox', { name: 'Second Fixture Podcast' })).not.toBeVisible()

    // Gone from the podcasts overview too.
    await page.goto('/ui/podcasts')
    await expect(page.getByText('Transcript E2E Podcast', { exact: true })).toBeVisible()
    await expect(page.getByText('Second Fixture Podcast', { exact: true })).not.toBeVisible()
})

test('playing an episode drives the bottom player bar', async ({ page }) => {
    await page.goto(detailPage)
    await playEpisode(page, 'Smoke Episode 1')

    // Bottom bar shows the running episode and time advances.
    await expect(page.getByTestId('audio-player-bar').getByText('Smoke Episode 1')).toBeVisible()
    const t1 = await audioCurrentTime(page)
    await expect.poll(() => audioCurrentTime(page)).toBeGreaterThan(t1)

    // Pause stops the clock, play resumes it (the bar's own button; the
    // episode row has one too).
    await page.getByTestId('audio-player-bar').getByRole('button', { name: 'Pause', exact: true }).click()
    const paused = await audioCurrentTime(page)
    await page.waitForTimeout(700)
    expect(await audioCurrentTime(page)).toBeCloseTo(paused, 1)

    await page.getByTestId('audio-player-bar').getByRole('button', { name: 'Play', exact: true }).click()
    await expect.poll(() => audioCurrentTime(page)).toBeGreaterThan(paused)
})

test('volume above 100 % amplifies through WebAudio and keeps playing', async ({ page }) => {
    // Track the audio contexts the page creates.
    await page.addInitScript(() => {
        const Native = window.AudioContext
        const contexts: AudioContext[] = []
        Object.assign(window, { __audioContexts: contexts })
        window.AudioContext = class extends Native {
            constructor(options?: AudioContextOptions) {
                super(options)
                contexts.push(this)
            }
        }
    })
    const contextStates = () =>
        page.evaluate(() =>
            ((window as unknown as { __audioContexts: AudioContext[] }).__audioContexts ?? []).map((c) => c.state),
        )

    await page.goto(detailPage)
    await playEpisode(page, 'Smoke Episode 1')
    await expect(page.getByTestId('audio-player-bar').getByText('100%')).toBeVisible()
    // Up to 100 % the element plays on its own.
    expect(await contextStates()).toEqual([])

    // ArrowUp raises the volume by 5 %: 100 % -> 200 %.
    await page.locator('body').click({ position: { x: 5, y: 5 } })
    for (let i = 0; i < 20; i++) {
        await page.keyboard.press('ArrowUp')
    }
    await expect(page.getByTestId('audio-player-bar').getByText('200%')).toBeVisible()
    await expect.poll(contextStates).toEqual(['running'])

    // Still audible: the element plays on at full volume behind the gain.
    expect(await page.locator('#audio-player').evaluate((media: HTMLMediaElement) => media.volume)).toBe(1)
    const t1 = await audioCurrentTime(page)
    await expect.poll(() => audioCurrentTime(page)).toBeGreaterThan(t1)
})

test('detailed player shows description and chapters tabs', async ({ page }) => {
    await page.goto(detailPage)
    await playEpisode(page, 'Smoke Episode 1')
    await openDetailedPlayer(page)

    // Description tab is active by default and renders the episode description
    // (the detailed player portal is appended to <body>, hence .last()).
    await expect(page.getByText('Fixture episode Smoke Episode 1').last()).toBeVisible()

    // Chapters tab is reachable (the fixture has none, so just the header row).
    await page.getByText('Chapters', { exact: true }).click()
    await expect(page.getByText('Description', { exact: true })).toBeVisible()
})

test('episode metadata search finds fixture episodes', async ({ page }) => {
    await page.goto('/ui/podcasts/search')

    await page.locator('#search-input').fill('Plain Episode')
    await expect(page.getByText('Plain Episode 2', { exact: true })).toBeVisible()
    await expect(page.getByText('Fixture episode Plain Episode 2', { exact: true })).toBeVisible()
})

test('podcast settings modal exposes the per-podcast configuration', async ({ page }) => {
    await page.goto(detailPage)

    await page.locator('svg.lucide-settings').locator('xpath=ancestor::button[1]').click()

    await expect(page.getByText('Automatically download new episodes')).toBeVisible()
    await expect(page.getByText('Automatically update podcasts')).toBeVisible()
    await expect(page.getByText('Auto-transcribe', { exact: true })).toBeVisible()
})

test('the aggregated rss feed names each item source podcast', async ({ page }) => {
    // The shared channel is "Podfetch"; each item carries its originating show
    // via <source> and itunes:author so readers can tell them apart (#2055).
    const rss = await (await page.request.get('/rss')).text()

    expect(rss).toContain('<source')
    expect(rss).toContain('Transcript E2E Podcast')
    expect(rss).toContain('<itunes:author>Transcript E2E Podcast</itunes:author>')
    expect(rss).toContain(`rss/${seed.podcastId}`)
    // Each item links to its episode page in the UI instead of a bare guid.
    expect(rss).toContain(`<link>`)
    expect(rss).toContain(`ui/podcasts/${seed.podcastId}/episodes`)
})

test('the episode list can be filtered to downloaded episodes', async ({ page }) => {
    await page.goto(detailPage)
    const downloaded = page.getByRole('button', { name: 'Downloaded', exact: true })
    await downloaded.click()
    await expect(downloaded).toHaveAttribute('aria-pressed', 'true')
    // Both fixture episodes are downloaded.
    await expect(page.locator('div[id^="episode_"]')).toHaveCount(2)
})

test('the sleep timer can be set and turned off from the full player', async ({ page }) => {
    await page.goto(detailPage)
    await playEpisode(page, 'Smoke Episode 1')
    await openDetailedPlayer(page)
    const player = page.getByRole('dialog', { name: 'Player' })

    await player.getByRole('button', { name: 'Sleep timer' }).click()
    await page.getByRole('menuitem', { name: '15 min' }).click()
    await expect(player.getByRole('button', { name: /^Sleep timer, 1[45] minutes left$/ })).toBeVisible()

    await player.getByRole('button', { name: /^Sleep timer, / }).click()
    await page.getByRole('menuitem', { name: 'Turn off' }).click()
    await expect(player.getByRole('button', { name: 'Sleep timer' })).toBeVisible()
})
