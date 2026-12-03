import { expect, test } from '@playwright/test'
import { readSeed } from '../helpers'

const seed = readSeed()

test('favoriting a podcast lists it on the favorites page', async ({ page }) => {
    await page.goto('/ui/podcasts')
    await expect(page.getByText('Transcript E2E Podcast', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Add to favorites' }).first().click()

    await expect(async () => {
        await page.goto('/ui/favorites')
        await expect(page.getByText('Transcript E2E Podcast', { exact: true })).toBeVisible({
            timeout: 2_000,
        })
    }).toPass({ timeout: 15_000 })

    // Unfavor again so the favorites page returns to its empty state.
    await page.getByRole('button', { name: 'Remove from favorites' }).first().click()
    await expect(async () => {
        await page.goto('/ui/favorites')
        await expect(page.getByText('Transcript E2E Podcast', { exact: true })).not.toBeVisible({
            timeout: 2_000,
        })
    }).toPass({ timeout: 15_000 })
})

test('timeline shows the downloaded fixture episodes', async ({ page }) => {
    await page.goto('/ui/timeline')

    // "Only favorite podcasts" is on by default; the fixture podcast is not
    // favored, so widen the filter first. The switch is a skeleton until the
    // filter has loaded, so wait for it before clicking.
    const onlyFavored = page.getByRole('switch', { name: 'Only favorite podcasts' })
    await expect(onlyFavored).toBeChecked()
    // The switch's track is the label around the visually hidden checkbox.
    await onlyFavored.locator('xpath=..').click()
    await expect(onlyFavored).not.toBeChecked()

    await expect(page.getByText('Smoke Episode 1', { exact: true }).first()).toBeVisible()
})

test('episodes archive lists downloaded episodes', async ({ page }) => {
    await page.goto('/ui/episodes')

    await expect(page.getByText('Smoke Episode 1', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Plain Episode 2', { exact: true }).first()).toBeVisible()
})

test('statistics page renders its charts', async ({ page }) => {
    await page.goto('/ui/stats')

    // The listening-behavior chart axes carry translated weekday labels.
    await expect(page.getByText('Monday').first()).toBeVisible()
})

test('inbox page renders', async ({ page }) => {
    await page.goto('/ui/inbox')

    await expect(page.getByRole('heading').first()).toBeVisible()
})

test('a playlist can be created, opened, played and deleted', async ({ page }) => {
    await page.goto('/ui/home/playlist')

    // "Create playlist" while there are none, "New playlist" once there are.
    await page
        .getByRole('button', { name: /^(New playlist|Create playlist)$/ })
        .first()
        .click()
    const dialog = page.getByRole('dialog')
    const save = dialog.getByRole('button', { name: 'Create playlist' })

    await dialog.getByLabel('Playlist name').fill('E2E Test Playlist')
    await expect(save).toBeDisabled()

    // Pick an episode from the search; it shows up in the playlist on the right.
    await dialog.getByRole('textbox', { name: 'Search episodes' }).fill('Smoke Episode')
    const results = dialog.getByRole('list', { name: 'Add episodes' })
    await results
        .getByRole('listitem')
        .filter({ hasText: 'Smoke Episode 1' })
        .getByRole('button', { name: 'Add to playlist' })
        .click()
    await expect(dialog.getByRole('list', { name: 'In this playlist' }).getByText('Smoke Episode 1')).toBeVisible()
    await save.click()

    const name = page.getByRole('link', { name: 'E2E Test Playlist', exact: true })
    await expect(name).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/^1 episode/).first()).toBeVisible()

    // The detail page lists the episode and plays the playlist.
    await name.click()
    await expect(page.getByRole('heading', { level: 1, name: 'E2E Test Playlist' })).toBeVisible()
    await expect(page.getByText('Smoke Episode 1', { exact: true }).first()).toBeVisible()
    await page.getByRole('button', { name: /^(Play all|Continue listening)$/ }).click()
    await expect(page.getByTestId('audio-player-bar').getByText('Smoke Episode 1')).toBeVisible()

    // Deleting asks first, then leads back to the overview.
    await page.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page).toHaveURL(/\/home\/playlist$/)
    await expect(page.getByRole('link', { name: 'E2E Test Playlist', exact: true })).toHaveCount(0)
})

test('user menu exposes profile and administration entries', async ({ page }) => {
    await page.goto(`/ui/podcasts/${seed.podcastId}/episodes`)

    await page.locator('svg.lucide-circle-user-round').first().locator('xpath=ancestor::button[1]').click()
    await expect(page.getByText('Profile', { exact: true })).toBeVisible()
    await expect(page.getByText('System information', { exact: true })).toBeVisible()
    await expect(page.getByText('User Administration', { exact: true })).toBeVisible()
})
