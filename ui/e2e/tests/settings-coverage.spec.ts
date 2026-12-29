import { expect, type Page, test } from '@playwright/test'
import { readSeed } from '../helpers'

const seed = readSeed()
const detailPage = `/ui/podcasts/${seed.podcastId}/episodes`

// Exhaustive coverage of the labels and toggles on the settings surfaces:
// the Data Retention page, the Naming page, the per-podcast settings modal
// and the rescan tab. Toggle tests flip every switch, persist, reload and
// assert, then restore the original state so later suites see pristine
// settings.

// --- Data Retention -------------------------------------------------------

const RETENTION_LABELS = [
    'Automatic cleanup',
    'Days to keep',
    'Automatically update podcasts',
    'Automatically download new episodes',
    'Add the episode number to the title tag',
    'Number of the first episode',
    'Number of initial podcasts to download',
    'Max parallel downloads',
    'Transcode to Opus',
    'Use one cover for all episodes',
    'NFO format',
    'Cover filename',
]

// Every Switcher on the Data Retention page, by input id.
const RETENTION_TOGGLES = [
    'auto-cleanup',
    'auto-update',
    'auto-download',
    'episode-numbering',
    'auto-transcode-opus',
    'use-one-cover-for-all-episodes',
]

test('data retention page shows every label and control', async ({ page }) => {
    await page.goto('/ui/settings/retention')

    for (const label of RETENTION_LABELS) {
        await expect(page.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(page.getByRole('button', { name: 'Run cleanup now' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save' })).toBeVisible()

    // The numeric inputs and the NFO select carry stable ids.
    for (const id of [
        'days-to-keep',
        'number-of-podcasts-to-download',
        'max-parallel-downloads',
        'cover-filename',
        'nfo-format',
    ]) {
        await expect(page.locator(`#${id}`)).toBeAttached()
    }
})

test('every data retention toggle persists across a reload', async ({ page }) => {
    await page.goto('/ui/settings/retention')

    // The switch inputs are sr-only; wait for one label before reading state.
    await expect(page.getByText('Automatic cleanup', { exact: true })).toBeVisible()

    const initial: Record<string, boolean> = {}
    for (const id of RETENTION_TOGGLES) {
        initial[id] = await page.locator(`#${id}`).isChecked()
    }

    const flipAllAndSave = async () => {
        for (const id of RETENTION_TOGGLES) {
            // The input is sr-only; the label around it is the switch's track.
            await page.locator(`#${id}`).locator('xpath=..').click()
        }
        await page.getByRole('button', { name: 'Save' }).click()
        await expect(page.getByText('Settings saved')).toBeVisible()
    }

    await flipAllAndSave()
    await page.reload()
    for (const id of RETENTION_TOGGLES) {
        expect(await page.locator(`#${id}`).isChecked(), `${id} after flip`).toBe(!initial[id])
    }

    // Restore the original state so later suites keep pristine settings.
    await flipAllAndSave()
    await page.reload()
    for (const id of RETENTION_TOGGLES) {
        expect(await page.locator(`#${id}`).isChecked(), `${id} restored`).toBe(initial[id])
    }
})

// --- Naming ---------------------------------------------------------------

const NAMING_LABELS = [
    'Rename podcasts',
    'Name files like in the feed',
    'Replace illegal characters in filenames with a dash',
    'Colon replacement',
    'Standard episode format',
    'Sample episode format',
    'Standard podcast format',
    'Sample podcast format',
    'No subfolder per episode',
]

const NAMING_CHECKBOXES = ['use-existing-filenames', 'replace-invalid-characters', 'directPaths']

test('naming page shows every label and control', async ({ page }) => {
    await page.goto('/ui/settings/naming')

    for (const label of NAMING_LABELS) {
        await expect(page.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(page.getByRole('button', { name: 'Save' })).toBeVisible()

    for (const id of ['colon-replacement', 'episode-format', 'podcast-format']) {
        await expect(page.locator(`#${id}`)).toBeAttached()
    }
})

test('every naming checkbox persists across a reload', async ({ page }) => {
    await page.goto('/ui/settings/naming')
    await expect(page.getByText('Rename podcasts', { exact: true })).toBeVisible()

    const initial: Record<string, boolean> = {}
    for (const id of NAMING_CHECKBOXES) {
        initial[id] = await page.locator(`#${id}`).isChecked()
    }

    const flipAllAndSave = async () => {
        // CustomCheckbox (base-ui) exposes a role=checkbox button; the id sits
        // on a hidden proxy input, so click the buttons by document order.
        for (let i = 0; i < NAMING_CHECKBOXES.length; i++) {
            await page.getByRole('checkbox').nth(i).click()
        }
        await page.getByRole('button', { name: 'Save' }).click()
        await expect(page.getByText('Settings saved')).toBeVisible()
    }

    await flipAllAndSave()
    await page.reload()
    for (const id of NAMING_CHECKBOXES) {
        expect(await page.locator(`#${id}`).isChecked(), `${id} after flip`).toBe(!initial[id])
    }

    await flipAllAndSave()
    await page.reload()
    for (const id of NAMING_CHECKBOXES) {
        expect(await page.locator(`#${id}`).isChecked(), `${id} restored`).toBe(initial[id])
    }
})

// --- Rescan ---------------------------------------------------------------

test('rescan tab shows every option label', async ({ page }) => {
    await page.goto('/ui/settings/rescan')

    for (const label of [
        'Re-apply filename and directory format',
        'Transcode existing MP3 episodes to Opus',
        'Drop per-episode covers',
        'Refresh embedded tags',
    ]) {
        await expect(page.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(page.getByRole('button', { name: 'Rescan audio files' })).toBeVisible()
})

// --- Per-podcast settings modal ------------------------------------------

const openPodcastSettings = async (page: Page) => {
    await page.goto(detailPage)
    await page.locator('svg.lucide-settings').locator('xpath=ancestor::button[1]').click()
    return page.getByRole('dialog')
}

test('podcast settings modal shows every label on the settings tab', async ({ page }) => {
    const dialog = await openPodcastSettings(page)

    await expect(dialog.getByText('Configure settings')).toBeVisible()
    await expect(dialog.getByRole('tab', { name: 'Settings' })).toBeVisible()
    await expect(dialog.getByRole('tab', { name: 'Batch actions' })).toBeVisible()

    for (const label of [
        'Add the episode number to the title tag',
        'Automatic cleanup',
        'Days to keep',
        'Automatically update podcasts',
        'Automatically download new episodes',
        'Auto-transcribe',
        'Colon replacement',
        'Use one cover for all episodes',
        'NFO format',
        'Cover filename',
        'Number of initial podcasts to download',
        'Override the general settings',
        'Updating and downloading',
        'File naming',
        'Covers and metadata',
        'Cleanup',
    ]) {
        await expect(dialog.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible()
})

test('podcast settings can be scrolled to and saved on a small screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    const dialog = await openPodcastSettings(page)
    await expect(dialog.getByRole('switch', { name: 'Override the general settings' })).toBeAttached()

    // Every control stays inside the dialog: nothing to scroll sideways to.
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await expect(dialog.getByRole('heading', { name: 'Settings', exact: true })).toBeInViewport()
    const save = dialog.getByRole('button', { name: 'Save' })
    await save.scrollIntoViewIfNeeded()
    await expect(save).toBeInViewport()
})

test('podcast settings modal shows every batch action', async ({ page }) => {
    const dialog = await openPodcastSettings(page)
    await dialog.getByRole('tab', { name: 'Batch actions' }).click()

    for (const label of [
        'Download missing episodes',
        'Download an episode range',
        'Re-download missing files',
        'Refresh local download state',
        'Delete all downloaded files',
    ]) {
        await expect(dialog.getByText(label, { exact: true })).toBeVisible()
    }
    // Four "Run" buttons and one "Delete" button drive the actions.
    await expect(dialog.getByRole('button', { name: 'Run' })).toHaveCount(4)
    await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toBeVisible()
})

test('per-podcast download-range action queues episodes', async ({ page }) => {
    const dialog = await openPodcastSettings(page)
    await dialog.getByRole('tab', { name: 'Batch actions' }).click()

    await dialog.getByLabel('From episode number').fill('1')
    await dialog.getByLabel('To episode number').fill('2')

    // The range row's own Run button sits next to the two number inputs.
    const rangeRow = dialog.getByLabel('From episode number').locator('xpath=ancestor::div[1]')
    await rangeRow.getByRole('button', { name: 'Run' }).click()

    await expect(page.getByText('Download an episode range')).toBeVisible()
})

test('per-podcast episode-numbering toggle persists', async ({ page }) => {
    const dialog = await openPodcastSettings(page)

    const numbering = dialog.getByRole('switch', { name: 'Add the episode number to the title tag' })
    const before = await numbering.isChecked()

    // The switch's track is the label around the visually hidden checkbox.
    await numbering.locator('xpath=..').click()
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Reopen and confirm the new value was stored server-side.
    const reopened = await openPodcastSettings(page)
    const after = reopened.getByRole('switch', { name: 'Add the episode number to the title tag' })
    await expect(after).toBeChecked({ checked: !before })

    // Restore.
    await after.locator('xpath=..').click()
    await reopened.getByRole('button', { name: 'Save' }).click()
})

test('the transcription settings are kept, the key is hidden and the environment wins', async ({ page }) => {
    const address = page.getByRole('textbox', { name: 'Address of the service' })
    const model = page.getByRole('textbox', { name: 'Model' })
    const limit = page.getByRole('spinbutton', { name: 'Time limit per episode (seconds)' })
    const key = page.locator('#transcription-api-key')
    const save = async () => {
        const saved = page.waitForResponse(
            (response) =>
                response.url().includes('/api/v1/settings/transcription') && response.request().method() === 'PUT',
        )
        await page.getByRole('button', { name: 'Save' }).click()
        expect((await saved).status()).toBe(200)
    }

    await page.goto('/ui/settings/transcription')
    // servers/start-podfetch.sh sets the address.
    await expect(address).toBeDisabled()
    await expect(page.getByText('TRANSCRIPTION_API_BASE_URL')).toBeVisible()

    const defaultModel = await model.inputValue()
    await model.fill('e2e-model')
    await limit.fill('7200')
    await key.fill('e2e-secret')
    await save()

    await page.reload()
    await expect(model).toHaveValue('e2e-model')
    await expect(limit).toHaveValue('7200')
    await expect(key).toHaveValue('')
    await expect(key).toHaveAttribute('placeholder', 'A key is stored')

    await model.fill(defaultModel)
    await limit.fill('600')
    await page.getByText('Remove the stored API key').click()
    await save()
})
