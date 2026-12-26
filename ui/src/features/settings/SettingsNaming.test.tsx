import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import type { components } from '../../../schema'
import { API, apiGet } from '../../../test/api'
import { server } from '../../../test/msw/server'
import { renderWithProviders } from '../../../test/render'
import { SettingsNaming } from './SettingsNaming'

type Setting = components['schemas']['Setting']

const settings: Setting = {
    id: '1',
    autoCleanup: false,
    autoCleanupDays: 30,
    autoDownload: true,
    autoTranscodeOpus: false,
    autoUpdate: true,
    directPaths: false,
    episodeFormat: '{title}',
    podcastFormat: '{title}',
    podcastPrefill: 5,
    replaceInvalidCharacters: true,
    replacementStrategy: 'remove',
    useExistingFilename: false,
    useOneCoverForAllEpisodes: false,
}

describe('SettingsNaming', () => {
    it('previews a format and saves the naming settings', async () => {
        let saved: unknown
        server.use(
            apiGet('/api/v1/settings', settings),
            http.post(`${API}/api/v1/episodes/formatting`, async ({ request }) => {
                const { content } = (await request.json()) as { content: string }
                return HttpResponse.json(content.replace('{title}', 'My Episode').replace('{date}', '2026-01-01'))
            }),
            http.post(`${API}/api/v1/podcasts/formatting`, () => HttpResponse.json('My Podcast')),
            http.put(`${API}/api/v1/settings/name`, async ({ request }) => {
                saved = await request.json()
                return new HttpResponse(null, { status: 200 })
            }),
        )
        renderWithProviders(<SettingsNaming />)

        const episodeFormat = await screen.findByLabelText('Standard episode format')
        await waitFor(() => expect(screen.getByLabelText('Sample episode format')).toHaveValue('My Episode'))

        await userEvent.type(episodeFormat, ' {{date}')
        await waitFor(
            () => expect(screen.getByLabelText('Sample episode format')).toHaveValue('My Episode 2026-01-01'),
            {
                timeout: 3000,
            },
        )

        await userEvent.click(screen.getByRole('checkbox', { name: 'Name files like in the feed' }))
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() =>
            expect(saved).toEqual({
                replacementStrategy: 'remove',
                episodeFormat: '{title} {date}',
                replaceInvalidCharacters: true,
                useExistingFilename: true,
                podcastFormat: '{title}',
                directPaths: false,
            }),
        )
    })
})
