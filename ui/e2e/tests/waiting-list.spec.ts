import { expect, test } from '@playwright/test'

// The order of the waiting list against the real server: it survives a reload,
// and an episode that was played to the end leaves the list.

type Item = { podcastEpisode: { id: string; episode_id: string; name: string; total_time: number } }

test('the waiting list keeps its order and drops finished episodes', async ({ page, request }) => {
    const podcasts = (await (await request.get('/api/v1/podcasts')).json()) as { id: string }[]
    const episodes = (await (await request.get(`/api/v1/podcasts/${podcasts[0]?.id}/episodes`)).json()) as Item[]
    const [first, second] = episodes.map((item) => item.podcastEpisode)
    if (!first || !second) throw new Error('the seeded podcast has at least two episodes')
    for (const { id } of [first, second]) {
        await request.put(`/api/v1/episodes/${id}/triage`, { data: { status: 'queued' } })
    }

    await page.goto('/ui/waiting-list')
    // By exact text: other suites leave names like "Episode [attempt 0]" behind.
    const rows = page.getByText(first.name, { exact: true }).or(page.getByText(second.name, { exact: true }))
    await expect(rows).toHaveText([first.name, second.name])

    const stored = page.waitForResponse((response) => response.request().method() === 'PUT')
    await page.getByRole('button', { name: 'Move up' }).last().click()
    expect((await stored).ok()).toBe(true)
    await page.reload()
    await expect(rows).toHaveText([second.name, first.name])

    await request.put(`/api/v1/podcasts/episode/${second.episode_id}/played`, { data: { played: true } })
    await expect(async () => {
        await page.reload()
        await expect(rows).toHaveText([first.name], { timeout: 1000 })
    }).toPass()

    // Leave nothing behind for the other suites.
    await page.getByRole('button', { name: 'Clear waiting list' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Clear waiting list' }).click()
    await expect(page.getByText('Nothing queued yet', { exact: true })).toBeVisible()
    await request.put(`/api/v1/podcasts/episode/${second.episode_id}/played`, { data: { played: false } })
})
