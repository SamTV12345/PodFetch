import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import type { components } from '../../../../schema'
import { API, apiGet } from '../../../../test/api'
import { aPodcast } from '../../../../test/fixtures'
import { server } from '../../../../test/msw/server'
import { renderWithProviders } from '../../../../test/render'
import { PodcastSettingsModal } from './PodcastSettingsModal'

type Setting = components['schemas']['Setting']
type PodcastSetting = components['schemas']['PodcastSetting']

const globalSettings: Setting = {
    id: '1',
    autoCleanup: false,
    autoCleanupDays: 30,
    autoDownload: true,
    autoTranscodeOpus: false,
    autoUpdate: true,
    directPaths: false,
    episodeFormat: '{}',
    podcastFormat: '{}',
    podcastPrefill: 5,
    replaceInvalidCharacters: true,
    replacementStrategy: 'remove',
    useExistingFilename: false,
    useOneCoverForAllEpisodes: false,
}

const setup = () => {
    const saved: PodcastSetting[] = []
    server.use(
        // A podcast without its own settings yet.
        http.get(`${API}/api/v1/podcasts/:id/settings`, () => new HttpResponse(null, { status: 404 })),
        apiGet('/api/v1/settings', globalSettings),
        http.put(`${API}/api/v1/podcasts/:id/settings`, async ({ request }) => {
            const body = (await request.json()) as PodcastSetting
            saved.push(body)
            return HttpResponse.json(body)
        }),
    )
    renderWithProviders(<PodcastSettingsModal podcast={aPodcast({ id: 'p1' })} />)
    const open = async () => {
        await userEvent.click(screen.getByRole('button', { name: 'Podcast settings' }))
        return screen.findByRole('dialog')
    }
    return { saved, open }
}

describe('PodcastSettingsModal', () => {
    it('starts from the instance-wide settings and saves the edited draft', async () => {
        const { saved, open } = setup()
        const dialog = await open()

        const days = await within(dialog).findByRole('spinbutton', { name: /Days to keep/ })
        expect(days).toHaveValue(30)
        await userEvent.clear(days)
        await userEvent.type(days, '7')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(saved).toHaveLength(1))
        expect(saved[0]).toMatchObject({ podcastId: 'p1', autoCleanupDays: 7, activated: false })
    })

    it('downloads only the audio of YouTube videos unless a video quality is chosen', async () => {
        const { saved, open } = setup()
        let dialog = await open()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved).toHaveLength(1))
        expect(saved[0]?.downloadQuality).toBe('audio')

        await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        dialog = await open()
        await userEvent.click(await within(dialog).findByRole('combobox', { name: 'YouTube download' }))
        await userEvent.click(await screen.findByRole('option', { name: 'Video up to 1080p' }))
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(saved).toHaveLength(2))
        expect(saved[1]?.downloadQuality).toBe('video-1080')
    })

    it('saves the duration limits in seconds, entered in minutes', async () => {
        const { saved, open } = setup()
        const dialog = await open()

        const minimum = await within(dialog).findByRole('spinbutton', { name: /Minimum duration/ })
        expect(minimum).toHaveValue(null)
        await userEvent.type(minimum, '5')
        await userEvent.type(within(dialog).getByRole('spinbutton', { name: /Maximum duration/ }), '60')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(saved).toHaveLength(1))
        expect(saved[0]).toMatchObject({ minDurationSeconds: 300, maxDurationSeconds: 3600 })
    })

    it('numbers the episodes from the general start unless the podcast has its own', async () => {
        const { saved, open } = setup()
        const dialog = await open()

        const first = await within(dialog).findByRole('spinbutton', { name: 'Number of the first episode' })
        expect(first).toHaveValue(null)
        await userEvent.type(first, '1')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved).toHaveLength(1))
        expect(saved[0]?.firstEpisodeNumber).toBe(1)

        await userEvent.clear(first)
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(saved).toHaveLength(2))
        expect(saved[1]?.firstEpisodeNumber).toBeNull()
    })

    it('does not save a minimum that is longer than the maximum', async () => {
        const { saved, open } = setup()
        const dialog = await open()

        await userEvent.type(await within(dialog).findByRole('spinbutton', { name: /Minimum duration/ }), '10')
        await userEvent.type(within(dialog).getByRole('spinbutton', { name: /Maximum duration/ }), '2')

        expect(within(dialog).getByRole('alert')).toHaveTextContent(/minimum must not be longer/i)
        const save = within(dialog).getByRole('button', { name: 'Save' })
        expect(save).toBeDisabled()
        await userEvent.click(save)
        expect(saved).toHaveLength(0)
    })

    it('drops unsaved edits when the dialog is closed', async () => {
        const { open } = setup()
        let dialog = await open()
        const days = await within(dialog).findByRole('spinbutton', { name: /Days to keep/ })
        await userEvent.clear(days)
        await userEvent.type(days, '7')

        await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        dialog = await open()

        expect(await within(dialog).findByRole('spinbutton', { name: /Days to keep/ })).toHaveValue(30)
    })
})
